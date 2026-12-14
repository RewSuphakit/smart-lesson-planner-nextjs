'use client';

import { useState, useEffect, useMemo, useCallback, useRef, useDeferredValue } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';
import toast from '@/lib/toast';
import { parseClassroomName, matchInitialClassroomsForSemester } from '@/lib/classroom';
import { buildStudentSectionGroups } from '@/lib/studentSections';
import { useSemester } from '@/context/SemesterContext';
import {
  parseSafeDateStr,
  calculateScoreWeekDates,
  type Classroom,
  type Student,
  type ScoreStructure,
  type ScoresMap,
  type FullMatrixScoresMap,
} from './types';

export type ScoreTimetableEntry = {
  classroom_id: number | string | null;
  day_of_week: number;
  hours?: number;
  entry_type?: string;
  entryType?: string;
};

export function useScoresMatrix(
  initialClassrooms?: Classroom[],
  initialTimetableEntries?: ScoreTimetableEntry[]
) {
  const queryClient = useQueryClient();
  const { activeSemester } = useSemester();

  const [selectedClass, setSelectedClass] = useState('');
  const [activeTab, setActiveTab] = useState('entry');
  const [viewMode, setViewMode] = useState<'matrix' | 'weekly'>(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      return 'weekly';
    }
    return 'matrix';
  });

  // Settings State
  const [structures, setStructures] = useState<ScoreStructure[]>([]);
  const [structureSavedInDB, setStructureSavedInDB] = useState(false);

  // Weekly Entry State
  const [selectedLesson, setSelectedLesson] = useState('');
  const [scores, setScores] = useState<ScoresMap>({});

  // Full Matrix State
  const [matrixScores, setMatrixScores] = useState<FullMatrixScoresMap>({});
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);
  const [hasPendingChanges, setHasPendingChanges] = useState(false);

  // Modals State
  const [showExcelImportModal, setShowExcelImportModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);

  // Test Blueprint Calculator State
  const [showCalculator, setShowCalculator] = useState(false);
  const [totalAcademicScore, setTotalAcademicScore] = useState(40);
  const [theoryHoursPerWeek, setTheoryHoursPerWeek] = useState(2);
  const [practiceHoursPerWeek, setPracticeHoursPerWeek] = useState(2);
  const [curriculumWeeks, setCurriculumWeeks] = useState<number>(18);
  const [hasMidtermCalculator, setHasMidtermCalculator] = useState(true);
  const [scoreScaleMode, setScoreScaleMode] = useState<'standard_10' | 'direct_weight'>('standard_10');
  const [standardWeeklyBaseScore, setStandardWeeklyBaseScore] = useState<number>(10);

  // Attendance Integration State
  const [showAttendance, setShowAttendance] = useState(true);
  const [attendanceDate, setAttendanceDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [hideAbsentInWeekly, setHideAbsentInWeekly] = useState(true);
  const [semesterStartDate, setSemesterStartDate] = useState<string>('');
  const [selectedSectionKey, setSelectedSectionKey] = useState<string>('all');

  // ─── Query: Attendance for Selected Date ───
  const { data: attendanceRecords = {} as Record<string, string> } = useQuery<Record<string, string>>({
    queryKey: ['attendance-for-scores', selectedClass, attendanceDate],
    queryFn: async () => {
      const res = await api.get(`/attendance?classroom_id=${selectedClass}&date=${attendanceDate}`);
      const records = res.data.data || [];
      const mapping: Record<string, string> = {};
      records.forEach((r: { student_id: string | number; status: string }) => {
        mapping[String(r.student_id)] = r.status;
      });
      return mapping;
    },
    enabled: !!selectedClass && !!attendanceDate,
  });

  // ─── Query: All Classroom Attendance ───
  const { data: allClassAttendance = [] } = useQuery<{ id: number; student_id: number; date: string; status: string }[]>({
    queryKey: ['attendance-all-class-for-scores', selectedClass],
    queryFn: async () => {
      const res = await api.get(`/attendance?classroom_id=${selectedClass}&type=records`);
      return res.data.data || [];
    },
    enabled: !!selectedClass,
    staleTime: 2 * 60 * 1000,
  });

  const { weekDateMap, weekAttendanceMap } = useMemo(() => {
    if (!allClassAttendance || allClassAttendance.length === 0) {
      return { weekDateMap: {} as Record<number, string>, weekAttendanceMap: {} as Record<string, string> };
    }

    const validDates = allClassAttendance.map(r => parseSafeDateStr(r.date)).filter(d => d !== '');
    const uniqueDates = Array.from(new Set(validDates)).sort();

    const wDateMap: Record<number, string> = {};
    const dateToWeekMap = new Map<string, number>();
    uniqueDates.forEach((dateStr, idx) => {
      const weekNum = idx + 1;
      wDateMap[weekNum] = dateStr;
      dateToWeekMap.set(dateStr, weekNum);
    });

    const wAttMap: Record<string, string> = {};
    allClassAttendance.forEach(r => {
      const dateStr = parseSafeDateStr(r.date);
      if (dateStr) {
        const weekIndex = dateToWeekMap.get(dateStr);
        if (weekIndex) {
          wAttMap[`${r.student_id}_${weekIndex}`] = r.status;
        }
      }
    });

    return { weekDateMap: wDateMap, weekAttendanceMap: wAttMap };
  }, [allClassAttendance]);

  // ─── Query: All Timetable Entries ───
  const { data: allTimetableEntries = initialTimetableEntries || [] } = useQuery<ScoreTimetableEntry[]>({
    queryKey: ['timetable-all'],
    queryFn: async () => {
      const res = await api.get('/timetable');
      return res.data.data?.entries || [];
    },
    initialData: initialTimetableEntries && initialTimetableEntries.length > 0 ? initialTimetableEntries : undefined,
    staleTime: 5 * 60 * 1000,
  });

  // ─── Query: Classrooms ───
  const matchedInitialClassrooms = matchInitialClassroomsForSemester(initialClassrooms, activeSemester?.id);
  const { data: classrooms = matchedInitialClassrooms || [], isLoading: loadingClassrooms } = useQuery<Classroom[]>({
    queryKey: ['classrooms', activeSemester?.id ?? 'active'],
    queryFn: async () => {
      const url = activeSemester?.id ? `/classrooms?semester_id=${activeSemester.id}` : '/classrooms';
      const res = await api.get(url);
      return res.data.data || [];
    },
    initialData: matchedInitialClassrooms,
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    if (!loadingClassrooms && selectedClass && !classrooms.some(c => String(c.id) === String(selectedClass))) {
      setSelectedClass('');
      setHasPendingChanges(false);
    }
  }, [loadingClassrooms, classrooms, selectedClass]);

  const classroomObj = useMemo(
    () => classrooms.find(c => String(c.id) === String(selectedClass)),
    [classrooms, selectedClass]
  );

  // Auto-set semesterStartDate
  useEffect(() => {
    if (!selectedClass) return;

    if (classroomObj?.semester_start_date) {
      setSemesterStartDate(classroomObj.semester_start_date);
      try {
        localStorage.removeItem(`scores_start_date_${selectedClass}`);
      } catch {}
      return;
    }

    const stored = typeof window !== 'undefined' ? localStorage.getItem(`scores_start_date_${selectedClass}`) : null;
    if (stored) {
      setSemesterStartDate(stored);
      api.put(`/classrooms/${selectedClass}`, { semester_start_date: stored })
        .then(() => {
          queryClient.invalidateQueries({ queryKey: ['classrooms'] });
          try {
            localStorage.removeItem(`scores_start_date_${selectedClass}`);
          } catch {}
        })
        .catch((err) => console.warn('Failed to migrate semesterStartDate to DB:', err));
      return;
    }

    if (allClassAttendance && allClassAttendance.length > 0) {
      const validDates = allClassAttendance.map(r => parseSafeDateStr(r.date)).filter(d => d !== '').sort();
      if (validDates.length > 0) {
        setSemesterStartDate(validDates[0]);
        return;
      }
    }

    const d = new Date();
    setSemesterStartDate(`${d.getFullYear()}-05-18`);
  }, [selectedClass, classroomObj?.semester_start_date, allClassAttendance, queryClient]);

  const handleStartDateChange = async (newDate: string) => {
    setSemesterStartDate(newDate);
    if (!selectedClass) return;

    try {
      await api.put(`/classrooms/${selectedClass}`, { semester_start_date: newDate });
      queryClient.invalidateQueries({ queryKey: ['classrooms'] });
      try {
        localStorage.removeItem(`scores_start_date_${selectedClass}`);
      } catch {}
      toast.success('บันทึกวันเริ่มต้นภาคเรียนเรียบร้อย');
    } catch (err) {
      console.error('Failed to update semester_start_date in DB:', err);
      toast.error('ไม่สามารถบันทึกวันเริ่มต้นภาคเรียนลงฐานข้อมูลได้');
    }
  };

  const classTeachingDays = useMemo(() => {
    if (!selectedClass) return [2];
    const classEntries = allTimetableEntries.filter(e => String(e.classroom_id) === String(selectedClass));
    const days = Array.from(new Set(classEntries.map(e => Number(e.day_of_week))));
    return days.length > 0 ? days.sort((a, b) => a - b) : [2];
  }, [selectedClass, allTimetableEntries]);

  const calculatedWeekDates = useMemo(() => {
    const targetWeeks = classroomObj?.total_weeks || (classroomObj?.curriculum_type === 'pvs' ? 15 : 18);
    return calculateScoreWeekDates({
      semesterStartDate,
      teachingDays: classTeachingDays,
      totalWeeks: targetWeeks,
      actualAttendanceDates: allClassAttendance.map((r) => parseSafeDateStr(r.date)),
    });
  }, [semesterStartDate, classTeachingDays, classroomObj, allClassAttendance]);

  // ─── Composite Matrix Query ───
  const { data: matrixData, isLoading: matrixLoading, refetch: refetchMatrix } = useQuery({
    queryKey: ['scores-matrix-data', selectedClass],
    queryFn: async () => {
      const res = await api.get(`/scores?classroom_id=${selectedClass}&mode=matrix`);
      return res.data.data || { classroom: null, students: [], structures: [], scores: [] };
    },
    enabled: !!selectedClass,
  });

  const students: Student[] = useMemo(() => matrixData?.students || [], [matrixData?.students]);

  useEffect(() => {
    setSelectedSectionKey('all');
  }, [selectedClass]);

  const { groups: sectionGroups, hasMultipleSections, sharedBranch } = useMemo(
    () => buildStudentSectionGroups(students),
    [students]
  );

  useEffect(() => {
    if (selectedSectionKey !== 'all' && !sectionGroups.some(g => g.key === selectedSectionKey)) {
      setSelectedSectionKey('all');
    }
  }, [selectedSectionKey, sectionGroups]);

  const activeSectionGroup = useMemo(
    () => (selectedSectionKey === 'all' ? null : sectionGroups.find(g => g.key === selectedSectionKey) || null),
    [selectedSectionKey, sectionGroups]
  );

  const sectionScopedStudents = useMemo(() => {
    if (activeSectionGroup) return activeSectionGroup.students;
    if (sectionGroups.length > 0) return sectionGroups.flatMap(g => g.students);
    return students;
  }, [activeSectionGroup, sectionGroups, students]);

  const isPws = useMemo(() => {
    const nameOrDesc = `${classroomObj?.name || ''} ${classroomObj?.description || ''}`;
    return classroomObj?.curriculum_type === 'pvs' || Boolean(nameOrDesc.includes('ปวส') || nameOrDesc.includes('ปวส.'));
  }, [classroomObj]);

  const hasMidterm = useMemo(() => {
    if (isPws) return false;
    return Number(classroomObj?.midterm_weight ?? 0) > 0;
  }, [isPws, classroomObj]);

  const targetTeachingWeeks = useMemo(() => {
    if (classroomObj?.curriculum_type === 'custom' && classroomObj?.total_weeks) {
      return Math.max(1, Number(classroomObj.total_weeks));
    }
    if (classroomObj?.total_weeks && classroomObj.total_weeks > 1) {
      return Number(classroomObj.total_weeks) - 1;
    }
    return isPws ? 14 : 17;
  }, [classroomObj, isPws]);

  useEffect(() => {
    if (matrixData) {
      const fetchedStructs = matrixData.structures || [];
      const targetWeeks = targetTeachingWeeks;

      let finalStructs: ScoreStructure[];
      let savedInDB = false;
      if (fetchedStructs.length === 0) {
        finalStructs = Array.from({ length: targetWeeks }, (_, i) => ({
          lesson_number: i + 1,
          lesson_name: `บทที่/สัปดาห์ที่ ${i + 1}`,
          max_assignment_score: 10,
          max_post_test_score: 10,
          hours: 0,
        }));
      } else {
        let adjustedStructs = [...fetchedStructs];
        if (adjustedStructs.length > targetWeeks) {
          adjustedStructs = adjustedStructs.slice(0, targetWeeks);
        } else if (adjustedStructs.length < targetWeeks) {
          const diff = targetWeeks - adjustedStructs.length;
          const startNum = adjustedStructs.length + 1;
          const padding = Array.from({ length: diff }, (_, i) => ({
            lesson_number: startNum + i,
            lesson_name: `บทที่/สัปดาห์ที่ ${startNum + i}`,
            max_assignment_score: 10,
            max_post_test_score: 10,
            hours: 0,
          }));
          adjustedStructs = [...adjustedStructs, ...padding];
        }
        finalStructs = adjustedStructs;
        savedInDB = true;
      }

      setStructures(finalStructs);
      setStructureSavedInDB(savedInDB);

      const mScores: FullMatrixScoresMap = {};
      (matrixData.scores || []).forEach((s: {
        student_id: string | number;
        lesson_number: number;
        assignment_score: number | null;
        post_test_score: number | null;
      }) => {
        const key = `${s.student_id}_${s.lesson_number}`;
        mScores[key] = {
          assignment_score: s.assignment_score !== null ? s.assignment_score : '',
          post_test_score: s.post_test_score !== null ? s.post_test_score : '',
        };
      });
      setMatrixScores(mScores);

      if (finalStructs.length > 0) {
        setSelectedLesson(prev =>
          !prev || !finalStructs.some(s => String(s.lesson_number) === String(prev))
            ? finalStructs[0].lesson_number.toString()
            : prev
        );
      }
    }
  }, [matrixData, targetTeachingWeeks]);

  useEffect(() => {
    if (!selectedClass) {
      setStructures([]);
      setSelectedLesson('');
      setScores({});
      setMatrixScores({});
    }
  }, [selectedClass]);

  const matrixScoresRef = useRef<FullMatrixScoresMap>(matrixScores);
  useEffect(() => {
    matrixScoresRef.current = matrixScores;
  }, [matrixScores]);

  useEffect(() => {
    if (!selectedClass || !selectedLesson) return;

    const currentMatrix = matrixScoresRef.current;
    const scoresMap: ScoresMap = {};
    students.forEach(s => {
      const key = `${s.id}_${selectedLesson}`;
      const val = currentMatrix[key] || { assignment_score: '', post_test_score: '' };
      scoresMap[String(s.id)] = val;
    });
    setScores(scoresMap);
  }, [selectedLesson, students, selectedClass, viewMode, matrixData]);

  const prevSyncedLessonRef = useRef<string>('');
  useEffect(() => {
    if (!selectedLesson || prevSyncedLessonRef.current === selectedLesson) return;
    const weekNum = parseInt(selectedLesson);
    if (!isNaN(weekNum) && weekNum > 0) {
      const targetDate = calculatedWeekDates[weekNum] || weekDateMap[weekNum];
      if (targetDate) {
        prevSyncedLessonRef.current = selectedLesson;
        setAttendanceDate(targetDate);
      }
    }
  }, [selectedLesson, calculatedWeekDates, weekDateMap]);

  const deferredMatrixScores = useDeferredValue(matrixScores);

  const analyticsSummary = useMemo(() => {
    if (!sectionScopedStudents.length || !structures.length) {
      return { avgScore: 0, completionRate: 0, highestScore: 0, lowestScore: 0, totalMaxScore: 100 };
    }

    let totalPossibleAcademicScore = 0;
    structures.forEach(s => {
      totalPossibleAcademicScore += Number(s.max_assignment_score || 0) + Number(s.max_post_test_score || 0);
    });
    totalPossibleAcademicScore +=
      (hasMidterm ? Number(classroomObj?.midterm_max_score || 0) : 0) +
      Number(classroomObj?.final_max_score || 0) +
      Number(classroomObj?.affective_weight || 0);
    if (totalPossibleAcademicScore === 0) totalPossibleAcademicScore = 100;

    let totalStudentScoresSum = 0;
    let maxStudentScore = 0;
    let minStudentScore = Infinity;
    let gradedCount = 0;
    const totalPossibleCells = sectionScopedStudents.length * structures.length * 2;

    sectionScopedStudents.forEach(student => {
      let currentStudentTotal = 0;
      structures.forEach(struct => {
        const key = `${student.id}_${struct.lesson_number}`;
        const val = deferredMatrixScores[key];
        if (val) {
          if (val.assignment_score !== '' && val.assignment_score !== null) {
            currentStudentTotal += Number(val.assignment_score);
            gradedCount++;
          }
          if (val.post_test_score !== '' && val.post_test_score !== null) {
            currentStudentTotal += Number(val.post_test_score);
            gradedCount++;
          }
        }
      });
      currentStudentTotal +=
        (hasMidterm ? Number(student.midterm_score || 0) : 0) +
        Number(Math.max(0, Number(student.final_score || 0))) +
        Number(student.affective_score || 0);

      totalStudentScoresSum += currentStudentTotal;
      if (currentStudentTotal > maxStudentScore) maxStudentScore = currentStudentTotal;
      if (currentStudentTotal < minStudentScore) minStudentScore = currentStudentTotal;
    });

    const avgScore = sectionScopedStudents.length ? totalStudentScoresSum / sectionScopedStudents.length : 0;
    const completionRate = totalPossibleCells > 0 ? Math.round((gradedCount / totalPossibleCells) * 100) : 0;

    return {
      avgScore: Math.round(avgScore * 10) / 10,
      completionRate: Math.min(100, completionRate),
      highestScore: Math.round(maxStudentScore * 10) / 10,
      lowestScore: minStudentScore === Infinity ? 0 : Math.round(minStudentScore * 10) / 10,
      totalMaxScore: totalPossibleAcademicScore,
    };
  }, [sectionScopedStudents, structures, deferredMatrixScores, classroomObj, hasMidterm]);

  const attendanceStatusIndex = useMemo(() => {
    const index = new Map<string, string>();
    for (const r of allClassAttendance) {
      if (!r.status) continue;
      const key = `${r.student_id}_${parseSafeDateStr(r.date)}`;
      if (!index.has(key)) index.set(key, r.status);
    }
    return index;
  }, [allClassAttendance]);

  const getStudentAttendanceStatus = useCallback((studentId: string | number, weekLesson: string | number, targetDate?: string): string => {
    const idStr = String(studentId);
    const weekNum = parseInt(String(weekLesson));
    const dateStr = targetDate || (calculatedWeekDates[weekNum] || weekDateMap[weekNum] || (String(weekLesson) === String(selectedLesson) ? attendanceDate : ''));

    if (dateStr && dateStr === attendanceDate && attendanceRecords[idStr]) {
      return attendanceRecords[idStr];
    }
    if (dateStr) {
      const matchStatus = attendanceStatusIndex.get(`${idStr}_${dateStr}`);
      if (matchStatus) return matchStatus;
    }
    if (!isNaN(weekNum) && weekAttendanceMap[`${idStr}_${weekNum}`]) {
      return weekAttendanceMap[`${idStr}_${weekNum}`];
    }
    if (String(weekLesson) === String(selectedLesson) && attendanceRecords[idStr]) {
      return attendanceRecords[idStr];
    }
    return '';
  }, [attendanceRecords, attendanceStatusIndex, weekAttendanceMap, calculatedWeekDates, weekDateMap, attendanceDate, selectedLesson]);

  const weeklyDisplayedStudents = useMemo(() => {
    const weekNum = parseInt(selectedLesson);
    if (isNaN(weekNum) || weekNum <= 0) return sectionScopedStudents;

    return sectionScopedStudents.filter(student => {
      const status = getStudentAttendanceStatus(student.id, weekNum);
      if (hideAbsentInWeekly && (status === 'absent' || status === 'leave')) {
        return false;
      }
      return true;
    });
  }, [sectionScopedStudents, selectedLesson, hideAbsentInWeekly, getStudentAttendanceStatus]);

  const weeklyAttendanceCounts = useMemo(() => {
    if (!selectedLesson) {
      return { absent: 0, leave: 0, present: 0, late: 0, noData: 0, total: sectionScopedStudents.length };
    }
    const weekNum = parseInt(selectedLesson);
    if (isNaN(weekNum)) {
      return { absent: 0, leave: 0, present: 0, late: 0, noData: 0, total: sectionScopedStudents.length };
    }

    let absent = 0;
    let leave = 0;
    let present = 0;
    let late = 0;
    let noData = 0;
    sectionScopedStudents.forEach(student => {
      const status = getStudentAttendanceStatus(student.id, weekNum);
      if (status === 'absent') absent++;
      else if (status === 'leave') leave++;
      else if (status === 'present') present++;
      else if (status === 'late') late++;
      else noData++;
    });

    return { absent, leave, present, late, noData, total: sectionScopedStudents.length };
  }, [sectionScopedStudents, selectedLesson, getStudentAttendanceStatus]);

  useEffect(() => {
    if (!selectedClass || !selectedLesson) return;
    const weekNum = parseInt(selectedLesson);
    if (isNaN(weekNum) || weekNum <= 0 || !students.length) return;

    let changedWeekly = false;
    let changedMatrix = false;

    setScores(prevScores => {
      const nextScores = { ...prevScores };
      students.forEach(student => {
        const status = getStudentAttendanceStatus(student.id, weekNum);
        if (status === 'absent' || status === 'leave') {
          const idStr = String(student.id);
          const currWeekly = nextScores[idStr];
          if (!currWeekly || currWeekly.assignment_score === '' || currWeekly.post_test_score === '') {
            nextScores[idStr] = {
              assignment_score: currWeekly?.assignment_score !== '' && currWeekly?.assignment_score !== undefined ? currWeekly.assignment_score : 0,
              post_test_score: currWeekly?.post_test_score !== '' && currWeekly?.post_test_score !== undefined ? currWeekly.post_test_score : 0,
            };
            changedWeekly = true;
          }
        }
      });
      return changedWeekly ? nextScores : prevScores;
    });

    setMatrixScores(prevMatrix => {
      const nextMatrixScores = { ...prevMatrix };
      students.forEach(student => {
        const status = getStudentAttendanceStatus(student.id, weekNum);
        if (status === 'absent' || status === 'leave') {
          const matrixKey = `${student.id}_${weekNum}`;
          const currMatrix = nextMatrixScores[matrixKey];
          if (!currMatrix || currMatrix.assignment_score === '' || currMatrix.post_test_score === '') {
            nextMatrixScores[matrixKey] = {
              assignment_score: currMatrix?.assignment_score !== '' && currMatrix?.assignment_score !== undefined ? currMatrix.assignment_score : 0,
              post_test_score: currMatrix?.post_test_score !== '' && currMatrix?.post_test_score !== undefined ? currMatrix.post_test_score : 0,
            };
            changedMatrix = true;
          }
        }
      });
      if (changedMatrix) {
        setHasPendingChanges(true);
      }
      return changedMatrix ? nextMatrixScores : prevMatrix;
    });
  }, [selectedLesson, selectedClass, students, getStudentAttendanceStatus]);

  const handleFillZeroForAbsentees = (targetWeekNum?: number) => {
    const targetWeek = targetWeekNum || (Number(selectedLesson) ? Number(selectedLesson) : null);
    let fillCount = 0;

    setMatrixScores(prev => {
      const next = { ...prev };
      sectionScopedStudents.forEach(student => {
        const weekNums = targetWeek ? [targetWeek] : structures.map(s => s.lesson_number);
        weekNums.forEach(wNum => {
          const status = getStudentAttendanceStatus(student.id, wNum);
          if (status === 'absent' || status === 'leave') {
            const key = `${student.id}_${wNum}`;
            const current = next[key];
            if (!current || current.assignment_score !== 0 || current.post_test_score !== 0) {
              next[key] = { assignment_score: 0, post_test_score: 0 };
              fillCount++;
            }
          }
        });
      });
      return next;
    });

    if (selectedLesson) {
      const weekNum = parseInt(selectedLesson);
      if (!isNaN(weekNum) && weekNum > 0) {
        setScores(prev => {
          const next = { ...prev };
          sectionScopedStudents.forEach(student => {
            const status = getStudentAttendanceStatus(student.id, weekNum);
            if (status === 'absent' || status === 'leave') {
              next[String(student.id)] = { assignment_score: 0, post_test_score: 0 };
            }
          });
          return next;
        });
      }
    }

    setHasPendingChanges(true);
    const scopeLabel = activeSectionGroup ? `ห้อง "${activeSectionGroup.label}"` : '';
    toast.success(`เติมคะแนน 0 ให้ผู้เรียนที่ขาด/ลา ${scopeLabel} (${fillCount} ช่อง) เรียบร้อยแล้ว`);
  };

  const handleFillSingleStudentZero = (studentId: string | number, lessonNum?: number) => {
    const targetLesson = lessonNum || parseInt(selectedLesson);
    if (!isNaN(targetLesson) && targetLesson > 0) {
      setMatrixScores(prev => ({
        ...prev,
        [`${studentId}_${targetLesson}`]: { assignment_score: 0, post_test_score: 0 },
      }));
    }
    setScores(prev => ({
      ...prev,
      [String(studentId)]: { assignment_score: 0, post_test_score: 0 },
    }));
    setHasPendingChanges(true);
    toast.success('กำหนดคะแนน 0 สำหรับนักเรียนที่ขาด/ลาแล้ว');
  };

  const handleStructureChange = (index: number, field: keyof ScoreStructure, value: string | number) => {
    const newStructs = [...structures];
    newStructs[index] = { ...newStructs[index], [field]: value };
    setStructures(newStructs);
  };

  // ─── Mutations ───
  const saveStructureMutation = useMutation({
    mutationFn: async (overrideStructures?: ScoreStructure[]) => {
      const targetStructures = overrideStructures || structures;
      await api.post(`/scores?classroom_id=${selectedClass}&type=structure`, {
        classroom_id: selectedClass,
        structures: targetStructures.map(s => ({
          ...s,
          max_assignment_score: parseFloat(String(s.max_assignment_score)) || 0,
          max_post_test_score: parseFloat(String(s.max_post_test_score)) || 0,
          hours: parseFloat(String(s.hours)) || 0,
        })),
      });
    },
    onSuccess: () => {
      toast.success('บันทึกโครงสร้างคะแนนเรียบร้อย');
      setStructureSavedInDB(true);
      queryClient.invalidateQueries({ queryKey: ['grades', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      refetchMatrix();
    },
    onError: () => {
      toast.error('บันทึกโครงสร้างคะแนนไม่สำเร็จ');
    },
  });

  const saveStructure = () => {
    if (!selectedClass) return;
    saveStructureMutation.mutate(undefined);
  };

  const handleMatrixScoreChange = useCallback((studentId: string | number, lessonNum: number, field: 'assignment_score' | 'post_test_score', value: string) => {
    const key = `${studentId}_${lessonNum}`;
    setMatrixScores(prev => ({
      ...prev,
      [key]: {
        ...(prev[key] || { assignment_score: '', post_test_score: '' }),
        [field]: value,
      },
    }));
    setHasPendingChanges(true);
  }, []);

  const handleWeeklyScoreChange = (studentId: string | number, field: 'assignment_score' | 'post_test_score', value: string) => {
    setScores(prev => ({
      ...prev,
      [studentId]: {
        ...(prev[studentId] || { assignment_score: '', post_test_score: '' }),
        [field]: value,
      },
    }));

    const key = `${studentId}_${selectedLesson}`;
    setMatrixScores(prev => ({
      ...prev,
      [key]: {
        ...(prev[key] || { assignment_score: '', post_test_score: '' }),
        [field]: value,
      },
    }));
    setHasPendingChanges(true);
  };

  const saveMatrixScoresMutation = useMutation({
    mutationFn: async () => {
      const currentMatrix = matrixScores;
      const bulkScores: {
        student_id: string | number;
        lesson_number: number;
        assignment_score?: number | string | null;
        post_test_score?: number | string | null;
      }[] = [];

      Object.keys(currentMatrix).forEach(key => {
        const [studentIdStr, lessonNumStr] = key.split('_');
        const lessonNumber = parseInt(lessonNumStr);
        const val = currentMatrix[key];
        if (val && !isNaN(lessonNumber)) {
          bulkScores.push({
            student_id: studentIdStr,
            lesson_number: lessonNumber,
            assignment_score: val.assignment_score,
            post_test_score: val.post_test_score,
          });
        }
      });

      await api.post(`/scores?classroom_id=${selectedClass}`, {
        classroom_id: selectedClass,
        scores: bulkScores,
      });
    },
    onSuccess: () => {
      setHasPendingChanges(false);
      const now = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      setLastSavedTime(now);
      toast.success('บันทึกคะแนนรวมเรียบร้อยแล้ว');
      queryClient.invalidateQueries({ queryKey: ['grades'] });
      queryClient.invalidateQueries({ queryKey: ['affective-students', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      refetchMatrix();
    },
    onError: () => {
      toast.error('บันทึกคะแนนไม่สำเร็จ');
    },
  });

  const saveWeeklyScoresMutation = useMutation({
    mutationFn: async () => {
      const currentScores = scores;
      const scoresArray = Object.keys(currentScores).map(studentId => ({
        student_id: studentId,
        assignment_score: currentScores[studentId]?.assignment_score,
        post_test_score: currentScores[studentId]?.post_test_score,
      }));

      await api.post(`/scores?classroom_id=${selectedClass}`, {
        classroom_id: selectedClass,
        lesson_number: selectedLesson,
        scores: scoresArray,
      });
    },
    onSuccess: () => {
      setHasPendingChanges(false);
      const now = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      setLastSavedTime(now);
      toast.success('บันทึกคะแนนเรียบร้อย');
      queryClient.invalidateQueries({ queryKey: ['grades'] });
      queryClient.invalidateQueries({ queryKey: ['affective-students', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      refetchMatrix();
    },
    onError: () => {
      toast.error('บันทึกคะแนนไม่สำเร็จ');
    },
  });

  const saveScores = () => {
    if (!selectedClass) return;
    if (viewMode === 'matrix') {
      saveMatrixScoresMutation.mutate();
    } else {
      saveWeeklyScoresMutation.mutate();
    }
  };

  const handleClassroomSelectChange = (newClassId: string) => {
    if (newClassId === selectedClass) return;
    setHasPendingChanges(false);
    setSelectedClass(newClassId);
  };

  const handleTabChange = (tab: string) => {
    if (tab === activeTab) return;
    setActiveTab(tab);
  };

  const handleViewModeChange = (mode: 'matrix' | 'weekly') => {
    if (mode === viewMode) return;
    setViewMode(mode);
  };

  const handleLessonChange = (newLesson: string) => {
    if (newLesson === selectedLesson) return;
    setSelectedLesson(newLesson);
    const weekNum = parseInt(newLesson);
    if (!isNaN(weekNum) && weekNum > 0) {
      const targetDate = calculatedWeekDates[weekNum] || weekDateMap[weekNum];
      if (targetDate) {
        setAttendanceDate(targetDate);
      }
    }
  };

  const handleOpenCalculator = () => {
    const nameOrDesc = `${classroomObj?.name || ''} ${classroomObj?.description || ''}`;
    const isPwsClass = Boolean(nameOrDesc.includes('ปวส') || nameOrDesc.includes('ปวส.') || classroomObj?.curriculum_type === 'pvs');
    const detectedWeeks = isPwsClass ? 15 : 18;
    setCurriculumWeeks(detectedWeeks);
    setHasMidtermCalculator(!isPwsClass && Number(classroomObj?.midterm_weight ?? 0) > 0);

    const assignWeight = Number(classroomObj?.assignment_weight) || 0;
    const postTestWeight = Number(classroomObj?.post_test_weight) || 0;
    const academicSum = assignWeight + postTestWeight;
    setTotalAcademicScore(academicSum > 0 ? academicSum : 40);

    const match = nameOrDesc.match(/\(?\b(\d+)\s*[-–/]\s*(\d+)\s*[-–/]\s*(\d+)\b\)?/);
    if (match) {
      const t = parseInt(match[1]);
      const p = parseInt(match[2]);
      if (!isNaN(t) && !isNaN(p) && (t > 0 || p > 0)) {
        setTheoryHoursPerWeek(t);
        setPracticeHoursPerWeek(p);
      }
    } else {
      const classEntries = allTimetableEntries.filter(e => String(e.classroom_id) === String(selectedClass));
      if (classEntries.length > 0) {
        let tHours = 0;
        let pHours = 0;
        classEntries.forEach((entry) => {
          const h = Number(entry.hours) || 1;
          if (entry.entry_type === 'lab' || entry.entryType === 'lab') pHours += h;
          else tHours += h;
        });
        if (tHours > 0 || pHours > 0) {
          setTheoryHoursPerWeek(tHours || 2);
          setPracticeHoursPerWeek(pHours || 2);
        }
      }
    }

    setShowCalculator(true);
  };

  const calculateBlueprint = (customTeachingWeeks?: number) => {
    const totalContactHours = (Number(theoryHoursPerWeek) || 0) + (Number(practiceHoursPerWeek) || 0);
    if (totalContactHours === 0) {
      toast.error('กรุณาระบุชั่วโมงทฤษฎีและปฏิบัติ (ต้องรวมกันมากกว่า 0)');
      return;
    }

    const weeksCount = customTeachingWeeks || targetTeachingWeeks;

    let effectiveStructures = structures;
    if (effectiveStructures.length !== weeksCount) {
      if (effectiveStructures.length > weeksCount) {
        effectiveStructures = effectiveStructures.slice(0, weeksCount);
      } else {
        const diff = weeksCount - effectiveStructures.length;
        const startNum = effectiveStructures.length + 1;
        const padding = Array.from({ length: diff }, (_, i) => ({
          lesson_number: startNum + i,
          lesson_name: `บทที่/สัปดาห์ที่ ${startNum + i}`,
          max_assignment_score: 10,
          max_post_test_score: 10,
          hours: totalContactHours,
        }));
        effectiveStructures = [...effectiveStructures, ...padding];
      }
    }

    let totalHours = 0;
    effectiveStructures.forEach(s => { totalHours += parseFloat(String(s.hours)) || 0; });

    if (totalHours === 0) {
      effectiveStructures = effectiveStructures.map(s => ({ ...s, hours: totalContactHours }));
      totalHours = effectiveStructures.reduce((sum, s) => sum + (Number(s.hours) || 0), 0);
    }

    const practiceRatio = practiceHoursPerWeek / totalContactHours;
    const theoryRatio = theoryHoursPerWeek / totalContactHours;

    let newStructs: ScoreStructure[] = [];

    if (scoreScaleMode === 'standard_10') {
      let assignPerWeek = standardWeeklyBaseScore;
      let postTestPerWeek = standardWeeklyBaseScore;

      if (practiceRatio > theoryRatio) {
        assignPerWeek = standardWeeklyBaseScore;
        postTestPerWeek = Math.max(1, Math.round(standardWeeklyBaseScore * (theoryRatio / practiceRatio)));
      } else if (theoryRatio > practiceRatio) {
        postTestPerWeek = standardWeeklyBaseScore;
        assignPerWeek = Math.max(1, Math.round(standardWeeklyBaseScore * (practiceRatio / theoryRatio)));
      }

      newStructs = effectiveStructures.map(s => ({
        ...s,
        hours: s.hours || totalContactHours,
        max_assignment_score: assignPerWeek,
        max_post_test_score: postTestPerWeek,
      }));

      const totalRaw = newStructs.reduce((sum, s) => sum + Number(s.max_assignment_score || 0) + Number(s.max_post_test_score || 0), 0);
      toast.success(`ตั้งค่าสัดส่วนสำเร็จ (${curriculumWeeks === 15 ? 'ปวส. 15 สัปดาห์' : 'ปวช. 18 สัปดาห์'})! สอบย่อยเต็ม ${postTestPerWeek} | งานเก็บเต็ม ${assignPerWeek} (รวมดิบ ${totalRaw} คะแนน — ทอนน้ำหนัก ${totalAcademicScore} ในหน้าตัดเกรดอัตโนมัติ)`);
    } else {
      let runningSkillTotal = 0;
      let runningTestTotal = 0;
      const targetSkillTotal = Math.round(totalAcademicScore * practiceRatio);
      const targetTestTotal = totalAcademicScore - targetSkillTotal;

      newStructs = effectiveStructures.map((s, index) => {
        const h = parseFloat(String(s.hours)) || 0;
        const baseScore = totalHours > 0 ? (h / totalHours) * totalAcademicScore : totalAcademicScore / effectiveStructures.length;
        let finalSkill: number;
        let finalPostTest: number;

        if (index === effectiveStructures.length - 1) {
          finalSkill = targetSkillTotal - runningSkillTotal;
          finalPostTest = targetTestTotal - runningTestTotal;
        } else {
          finalSkill = Math.round(baseScore * practiceRatio);
          finalPostTest = Math.round(baseScore * theoryRatio);
          runningSkillTotal += finalSkill;
          runningTestTotal += finalPostTest;
        }

        return {
          ...s,
          hours: s.hours || totalContactHours,
          max_assignment_score: Math.max(0, finalSkill),
          max_post_test_score: Math.max(0, finalPostTest),
        };
      });

      toast.success(`คำนวณสัดส่วนสำเร็จ (${curriculumWeeks === 15 ? 'ปวส. 15 สัปดาห์' : 'ปวช. 18 สัปดาห์'})! สอบย่อย = ${targetTestTotal} | งานเก็บ = ${targetSkillTotal} | รวม = ${totalAcademicScore}`);
    }

    setStructures(newStructs);
    setShowCalculator(false);
  };

  const saving = saveStructureMutation.isPending || saveMatrixScoresMutation.isPending || saveWeeklyScoresMutation.isPending;
  const currentStruct = structures.find(s => s.lesson_number.toString() === selectedLesson.toString()) || { max_assignment_score: 0, max_post_test_score: 0 };

  const selectedClassData = classrooms.find(c => String(c.id) === String(selectedClass));
  const activeParsed = useMemo(() => (selectedClassData ? parseClassroomName(selectedClassData.name) : null), [selectedClassData]);

  return {
    queryClient,
    selectedClass,
    setSelectedClass,
    activeTab,
    viewMode,
    structures,
    setStructures,
    structureSavedInDB,
    selectedLesson,
    scores,
    matrixScores,
    lastSavedTime,
    hasPendingChanges,
    showExcelImportModal,
    setShowExcelImportModal,
    showExportModal,
    setShowExportModal,
    showCalculator,
    setShowCalculator,
    totalAcademicScore,
    setTotalAcademicScore,
    theoryHoursPerWeek,
    setTheoryHoursPerWeek,
    practiceHoursPerWeek,
    setPracticeHoursPerWeek,
    curriculumWeeks,
    setCurriculumWeeks,
    hasMidtermCalculator,
    setHasMidtermCalculator,
    scoreScaleMode,
    setScoreScaleMode,
    standardWeeklyBaseScore,
    setStandardWeeklyBaseScore,
    showAttendance,
    setShowAttendance,
    attendanceDate,
    setAttendanceDate,
    hideAbsentInWeekly,
    setHideAbsentInWeekly,
    semesterStartDate,
    weekDateMap,
    weekAttendanceMap,
    classrooms,
    loadingClassrooms,
    classroomObj,
    calculatedWeekDates,
    matrixLoading,
    refetchMatrix,
    students,
    selectedSectionKey,
    setSelectedSectionKey,
    sectionGroups,
    hasMultipleSections,
    sharedBranch,
    activeSectionGroup,
    sectionScopedStudents,
    isPws,
    hasMidterm,
    analyticsSummary,
    getStudentAttendanceStatus,
    weeklyDisplayedStudents,
    weeklyAttendanceCounts,
    saving,
    currentStruct,
    selectedClassData,
    activeParsed,
    saveStructureMutation,
    saveStructure,
    saveScores,
    handleStartDateChange,
    handleFillZeroForAbsentees,
    handleFillSingleStudentZero,
    handleStructureChange,
    handleMatrixScoreChange,
    handleWeeklyScoreChange,
    handleClassroomSelectChange,
    handleTabChange,
    handleViewModeChange,
    handleLessonChange,
    handleOpenCalculator,
    calculateBlueprint,
  };
}

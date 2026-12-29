'use client';

import { useState, useEffect, useMemo, useCallback, useRef, useDeferredValue } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';
import { getThaiHolidays, HolidayInfo } from '@/lib/thaiHolidays';
import { buildStudentSectionGroups } from '@/lib/studentSections';
import { useSemester } from '@/context/SemesterContext';
import { matchInitialClassroomsForSemester } from '@/lib/classroom';
import {
  cacheClassroomRoster,
  cacheAttendanceState,
} from '@/lib/offlineAttendance';
import {
  TimetableEntry,
  Classroom,
  SemesterInfo,
  Student,
  AttendanceRecord,
  AttendanceDayNote,
  StudentStats,
  ActiveTab,
  ClassFilter,
  getSchemaDayOfWeek,
  parseClassroomName,
} from './types';

interface UseAttendanceDataParams {
  initialClassrooms?: Classroom[];
  initialTimetableEntries?: TimetableEntry[];
  selectedClass: string;
  setSelectedClass: (val: string) => void;
  date: string;
  activeTab: ActiveTab;
  historyStudent: Student | null;
  searchQuery: string;
  classFilter: ClassFilter;
  classSearch: string;
  selectedSectionKey: string;
  setSelectedSectionKey: (val: string) => void;
  setCollapsedSections: (val: Record<string, boolean>) => void;
  teachingDays: number[];
  setTeachingDays: (days: number[] | ((prev: number[]) => number[])) => void;
  matrixStartDate: string;
  matrixEndDate: string;
  autoSave: boolean;
  pendingAutoSaveRef: React.MutableRefObject<Map<string, string>>;
  dirtyManualIdsRef: React.MutableRefObject<Set<string>>;
}

export function useAttendanceData({
  initialClassrooms,
  initialTimetableEntries,
  selectedClass,
  setSelectedClass,
  date,
  activeTab,
  historyStudent,
  searchQuery,
  classFilter,
  classSearch,
  selectedSectionKey,
  setSelectedSectionKey,
  setCollapsedSections,
  teachingDays,
  setTeachingDays,
  matrixStartDate,
  matrixEndDate,
  autoSave,
  pendingAutoSaveRef,
  dirtyManualIdsRef,
}: UseAttendanceDataParams) {
  const queryClient = useQueryClient();
  const { activeSemester } = useSemester();

  const [students, setStudents] = useState<Student[]>([]);
  const [attendance, setAttendance] = useState<Record<string, string>>({});
  const [baselineAttendance, setBaselineAttendance] = useState<Record<string, string>>({});
  const [checkedAtMap, setCheckedAtMap] = useState<Record<string, string>>({});
  const [stats, setStats] = useState<StudentStats[]>([]);

  const initializedClassAndDate = useRef<string>('');
  const attendanceRef = useRef<Record<string, string>>(attendance);
  useEffect(() => {
    attendanceRef.current = attendance;
  }, [attendance]);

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

  // Reset selectedClass when active semester changes and the previous classroom no longer exists
  useEffect(() => {
    if (!loadingClassrooms && selectedClass && !classrooms.some(c => String(c.id) === String(selectedClass))) {
      setSelectedClass('');
    }
  }, [loadingClassrooms, classrooms, selectedClass, setSelectedClass]);

  // ─── Query: Semester Info ───
  const { data: semesterInfo } = useQuery<SemesterInfo>({
    queryKey: ['semester-info', selectedClass],
    queryFn: async () => {
      const res = await api.get(`/semester?classroom_id=${selectedClass}`);
      return res.data.data;
    },
    enabled: !!selectedClass,
    staleTime: 5 * 60 * 1000,
  });

  // ─── Query: Timetable Entries ───
  const { data: allTimetableEntries = initialTimetableEntries || [] } = useQuery<TimetableEntry[]>({
    queryKey: ['timetable-all'],
    queryFn: async () => {
      const res = await api.get('/timetable');
      return res.data.data?.entries || [];
    },
    initialData: initialTimetableEntries && initialTimetableEntries.length > 0 ? initialTimetableEntries : undefined,
    staleTime: 5 * 60 * 1000,
  });

  const todayEntries = useMemo(() => {
    const jsDay = new Date().getDay();
    const schemaDayOfWeek = (jsDay + 6) % 7;
    return allTimetableEntries.filter(e => {
      if (e.day_of_week !== schemaDayOfWeek) return false;
      if (e.start_period === 0) return false;
      if (e.entry_type === 'homeroom') return false;
      const name = `${e.subject_name || ''} ${e.subject_code || ''}`.toLowerCase();
      if (name.includes('เสาธง') || name.includes('โฮมรูม') || name.includes('เข้าแถว')) return false;
      return true;
    });
  }, [allTimetableEntries]);

  useEffect(() => {
    if (!selectedClass) return;
    const classEntries = allTimetableEntries.filter(
      e => String(e.classroom_id) === String(selectedClass) &&
        e.start_period !== 0 &&
        e.entry_type !== 'homeroom' &&
        !e.subject_name?.includes('เสาธง') &&
        !e.subject_name?.includes('เข้าแถว')
    );
    const timetableDays = Array.from(new Set(classEntries.map(e => e.day_of_week)));

    if (timetableDays.length > 0) {
      setTeachingDays(timetableDays.sort((a, b) => a - b));
    } else {
      setTeachingDays([0, 1, 2, 3, 4]);
    }
  }, [selectedClass, allTimetableEntries, setTeachingDays]);

  // ─── Query: Classroom Attendance Stats ───
  const { data: attendanceStatsData } = useQuery<StudentStats[]>({
    queryKey: ['attendance-stats', selectedClass],
    queryFn: async () => {
      const statsRes = await api.get(`/attendance?classroom_id=${selectedClass}`);
      return statsRes.data.data || [];
    },
    enabled: !!selectedClass,
    staleTime: 60 * 1000,
  });

  // ─── Query: Classroom & Semester Day Notes (Display-Only Activity/Special Days) ───
  const { data: dayNotes = [] } = useQuery<AttendanceDayNote[]>({
    queryKey: ['attendance-day-notes', selectedClass],
    queryFn: async () => {
      const res = await api.get(`/attendance/day-notes?classroom_id=${selectedClass}`);
      return res.data.data || [];
    },
    enabled: !!selectedClass,
    staleTime: 60 * 1000,
  });

  // ─── Query: Daily Attendance + Roster ───
  const { data: attendanceData, isLoading: loadingAttendance } = useQuery({
    queryKey: ['attendance-data', selectedClass, date],
    queryFn: async () => {
      const [classStudents, attRes] = await Promise.all([
        queryClient.fetchQuery({
          queryKey: ['students', 'classroom-roster', selectedClass],
          queryFn: async () => {
            const stuRes = await api.get(`/students?classroom_id=${selectedClass}&include_avatar=true`);
            return stuRes.data.data || [];
          },
          staleTime: 5 * 60 * 1000,
        }),
        api.get(`/attendance?classroom_id=${selectedClass}&date=${date}`),
      ]);

      const existing = attRes.data.data || [];
      const existingByStudentId = new Map<
        string,
        { student_id: string | number; status: string; updated_at?: string; created_at?: string }
      >(
        existing.map((e: { student_id: string | number; status: string; updated_at?: string; created_at?: string }) => [
          String(e.student_id),
          e,
        ])
      );

      const newAtt: Record<string, string> = {};
      const newCheckedAt: Record<string, string> = {};
      classStudents.forEach((s: Student) => {
        const found = existingByStudentId.get(String(s.id));
        newAtt[s.id] = found ? found.status : '';
        if (found && (found.updated_at || found.created_at)) {
          newCheckedAt[s.id] = found.updated_at || found.created_at || '';
        }
      });

      return {
        students: classStudents,
        attendance: newAtt,
        baselineAttendance: { ...newAtt },
        checkedAtMap: newCheckedAt,
      };
    },
    enabled: !!selectedClass,
    staleTime: 60 * 1000,
  });

  useEffect(() => {
    if (attendanceStatsData) {
      setStats(attendanceStatsData);
    }
  }, [attendanceStatsData]);

  useEffect(() => {
    if (attendanceData) {
      setStudents(attendanceData.students);
      setBaselineAttendance(attendanceData.baselineAttendance || attendanceData.attendance);

      const currentKey = `${selectedClass}_${date}`;
      if (initializedClassAndDate.current !== currentKey) {
        initializedClassAndDate.current = currentKey;
        dirtyManualIdsRef.current.clear();
        setAttendance(attendanceData.attendance);
        setCheckedAtMap(attendanceData.checkedAtMap || {});
      } else {
        setAttendance((prev) => {
          const next = { ...attendanceData.attendance };
          for (const [sId, pendingStatus] of pendingAutoSaveRef.current.entries()) {
            next[sId] = pendingStatus;
          }
          if (!autoSave) {
            dirtyManualIdsRef.current.forEach((sId) => {
              if (sId in prev) next[sId] = prev[sId];
            });
          }
          return next;
        });
        setCheckedAtMap((prev) => {
          const next = { ...(attendanceData.checkedAtMap || {}) };
          for (const [sId, pendingStatus] of pendingAutoSaveRef.current.entries()) {
            if (!pendingStatus) {
              delete next[sId];
            } else if (prev[sId]) {
              next[sId] = prev[sId];
            }
          }
          if (!autoSave) {
            dirtyManualIdsRef.current.forEach((sId) => {
              if (prev[sId]) next[sId] = prev[sId];
              else delete next[sId];
            });
          }
          return next;
        });
      }
    }
  }, [attendanceData, selectedClass, date, autoSave, pendingAutoSaveRef, dirtyManualIdsRef]);

  useEffect(() => {
    setSelectedSectionKey('all');
    setCollapsedSections({});
    if (!selectedClass) {
      setStudents([]);
      setAttendance({});
      setBaselineAttendance({});
      setCheckedAtMap({});
      setStats([]);
    }
  }, [selectedClass, setSelectedSectionKey, setCollapsedSections]);

  // ─── Section Grouping & Student Filtering ───
  const { groups: sectionGroups, hasMultipleSections, sharedBranch } = useMemo(
    () => buildStudentSectionGroups(students),
    [students]
  );

  useEffect(() => {
    if (selectedSectionKey !== 'all' && !sectionGroups.some(g => g.key === selectedSectionKey)) {
      setSelectedSectionKey('all');
    }
  }, [selectedSectionKey, sectionGroups, setSelectedSectionKey]);

  const activeSectionGroup = useMemo(
    () => (selectedSectionKey === 'all' ? null : sectionGroups.find(g => g.key === selectedSectionKey) || null),
    [selectedSectionKey, sectionGroups]
  );

  const sectionScopedStudents = useMemo(() => {
    if (activeSectionGroup) return activeSectionGroup.students;
    if (sectionGroups.length > 0) return sectionGroups.flatMap(g => g.students);
    return students;
  }, [activeSectionGroup, sectionGroups, students]);

  const deferredSearchQuery = useDeferredValue(searchQuery);

  const filteredStudents = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    if (!q) return sectionScopedStudents;
    return sectionScopedStudents.filter(student =>
      student.name.toLowerCase().includes(q) ||
      (student.student_code && student.student_code.toLowerCase().includes(q)) ||
      (student.grade_level && student.grade_level.toLowerCase().includes(q)) ||
      (student.branch && student.branch.toLowerCase().includes(q))
    );
  }, [sectionScopedStudents, deferredSearchQuery]);

  const visibleSectionGroups = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    if (!q) return sectionGroups;
    return sectionGroups
      .map(grp => ({
        ...grp,
        students: grp.students.filter(student =>
          student.name.toLowerCase().includes(q) ||
          (student.student_code && student.student_code.toLowerCase().includes(q)) ||
          (student.grade_level && student.grade_level.toLowerCase().includes(q)) ||
          (student.branch && student.branch.toLowerCase().includes(q))
        ),
      }))
      .filter(grp => grp.students.length > 0);
  }, [sectionGroups, deferredSearchQuery]);

  const sectionDailyStatsMap = useMemo(() => {
    const map: Record<string, { present: number; late: number; absent: number; leave: number; marked: number; total: number }> = {};
    sectionGroups.forEach(grp => {
      const st = { present: 0, late: 0, absent: 0, leave: 0, marked: 0, total: grp.students.length };
      grp.students.forEach(s => {
        const val = attendance[s.id];
        if (val) {
          st.marked++;
          if (val === 'present') st.present++;
          else if (val === 'late') st.late++;
          else if (val === 'absent') st.absent++;
          else if (val === 'leave') st.leave++;
        }
      });
      map[grp.key] = st;
    });
    return map;
  }, [sectionGroups, attendance]);

  const overallDailyMarked = useMemo(
    () => students.reduce((acc, s) => (attendance[s.id] ? acc + 1 : acc), 0),
    [students, attendance]
  );

  const dailyStats = useMemo(() => {
    const scStats = {
      present: 0,
      late: 0,
      absent: 0,
      leave: 0,
      total: sectionScopedStudents.length,
      marked: 0,
    };

    sectionScopedStudents.forEach(s => {
      const sStatus = attendance[s.id];
      if (sStatus) {
        scStats.marked++;
        if (sStatus === 'present') scStats.present++;
        else if (sStatus === 'late') scStats.late++;
        else if (sStatus === 'absent') scStats.absent++;
        else if (sStatus === 'leave') scStats.leave++;
      }
    });
    return scStats;
  }, [sectionScopedStudents, attendance]);

  // ─── Query: Matrix Records ───
  const { data: matrixRecords = [], isLoading: loadingMatrix } = useQuery<AttendanceRecord[]>({
    queryKey: ['attendance-matrix', selectedClass, matrixStartDate, matrixEndDate],
    queryFn: async () => {
      const res = await api.get(`/attendance?classroom_id=${selectedClass}&start_date=${matrixStartDate}&end_date=${matrixEndDate}`);
      return res.data.data || [];
    },
    enabled: !!selectedClass && activeTab === 'matrix',
  });

  // ─── Query: Single Student History ───
  const { data: historyData = [], isLoading: loadingHistory } = useQuery<AttendanceRecord[]>({
    queryKey: ['attendance-history', selectedClass, historyStudent?.id],
    queryFn: async () => {
      const res = await api.get(`/attendance?student_id=${historyStudent?.id}&classroom_id=${selectedClass}`);
      return res.data.data || [];
    },
    enabled: !!selectedClass && !!historyStudent?.id,
  });

  // Offline caching
  useEffect(() => {
    if (selectedClass && students && students.length > 0) {
      cacheClassroomRoster(selectedClass, students);
    }
  }, [selectedClass, students]);

  useEffect(() => {
    if (selectedClass && date && Object.keys(attendance).length > 0) {
      cacheAttendanceState(selectedClass, date, attendance);
    }
  }, [selectedClass, date, attendance]);

  // ─── Classroom Ratios & Live Student Stats ───
  const selectedClassData = classrooms.find(c => String(c.id) === String(selectedClass));
  const lateToAbsentRatio = Number(selectedClassData?.late_to_absent_ratio) || 3;
  const leaveToAbsentRatio = Number(selectedClassData?.leave_to_absent_ratio) || 2;
  const maxAllowedAbsences = selectedClassData
    ? Math.floor((Number(selectedClassData.total_classes) || 40) * (100 - (Number(selectedClassData.min_attendance_percent) || 80)) / 100)
    : 0;

  const statsMap = useMemo(() => {
    const baseMap = new Map<string, (typeof stats)[number]>();
    (stats || []).forEach(s => baseMap.set(String(s.student_id), s));

    const liveMap = new Map<string, StudentStats>();
    const allStudentIds = new Set<string>([
      ...students.map(s => String(s.id)),
      ...Array.from(baseMap.keys()),
    ]);

    allStudentIds.forEach(sId => {
      const base = baseMap.get(sId) || {
        student_id: sId,
        present_count: 0,
        late_count: 0,
        absent_count: 0,
        leave_count: 0,
        converted_absent_count: 0,
        remaining_late_count: 0,
        remaining_leave_count: 0,
        is_f: false,
      };

      const oldStatus = baselineAttendance[sId] || '';
      const newStatus = attendance[sId] || '';

      let present = Number(base.present_count) || 0;
      let late = Number(base.late_count) || 0;
      let absent = Number(base.absent_count) || 0;
      let leave = Number(base.leave_count) || 0;

      if (oldStatus !== newStatus) {
        if (oldStatus === 'present') present = Math.max(0, present - 1);
        else if (oldStatus === 'late') late = Math.max(0, late - 1);
        else if (oldStatus === 'absent') absent = Math.max(0, absent - 1);
        else if (oldStatus === 'leave') leave = Math.max(0, leave - 1);

        if (newStatus === 'present') present += 1;
        else if (newStatus === 'late') late += 1;
        else if (newStatus === 'absent') absent += 1;
        else if (newStatus === 'leave') leave += 1;
      }

      const convertedFromLate = Math.floor(late / lateToAbsentRatio);
      const convertedFromLeave = Math.floor(leave / leaveToAbsentRatio);
      const convertedAbsentCount = absent + convertedFromLate + convertedFromLeave;
      const remainingLateCount = late % lateToAbsentRatio;
      const remainingLeaveCount = leave % leaveToAbsentRatio;
      const isF = convertedAbsentCount > maxAllowedAbsences;

      liveMap.set(sId, {
        ...base,
        student_id: sId,
        present_count: present,
        late_count: late,
        absent_count: absent,
        leave_count: leave,
        converted_absent_count: convertedAbsentCount,
        remaining_late_count: remainingLateCount,
        remaining_leave_count: remainingLeaveCount,
        is_f: isF,
      });
    });

    return liveMap;
  }, [stats, students, baselineAttendance, attendance, lateToAbsentRatio, leaveToAbsentRatio, maxAllowedAbsences]);

  const getStudentStats = useCallback((studentId: string) => {
    return statsMap.get(String(studentId)) || {
      student_id: studentId,
      present_count: 0,
      late_count: 0,
      absent_count: 0,
      leave_count: 0,
      converted_absent_count: 0,
      remaining_late_count: 0,
      remaining_leave_count: 0,
    };
  }, [statsMap]);

  // ─── Holidays, Day Notes & Matrix Derived State ───
  const dayNoteByDate = useMemo(() => {
    const map = new Map<string, AttendanceDayNote>();
    dayNotes.forEach(dn => {
      map.set(dn.date, dn);
    });
    return map;
  }, [dayNotes]);

  const selectedDateNote = useMemo(() => {
    return dayNoteByDate.get(date) ?? null;
  }, [dayNoteByDate, date]);

  const rangeDayNotes = useMemo(() => {
    if (!matrixStartDate || !matrixEndDate) return dayNotes;
    return dayNotes.filter(dn => dn.date >= matrixStartDate && dn.date <= matrixEndDate);
  }, [dayNotes, matrixStartDate, matrixEndDate]);

  const holidayMap = useMemo(() => {
    const map: Record<string, HolidayInfo> = {};
    if (matrixStartDate && matrixEndDate) {
      const list = getThaiHolidays(matrixStartDate, matrixEndDate);
      list.forEach(h => {
        map[h.date] = h;
      });
    }
    rangeDayNotes.forEach(dn => {
      const mappedType: HolidayInfo['type'] =
        dn.type === 'holiday'
          ? 'school_holiday'
          : dn.type === 'no_class'
            ? 'no_class'
            : 'activity';
      map[dn.date] = {
        date: dn.date,
        name: dn.title,
        type: mappedType,
        note: dn.note,
        scope: dn.scope,
        dayNoteId: dn.id,
      };
    });
    return map;
  }, [matrixStartDate, matrixEndDate, rangeDayNotes]);

  const teachingDayGovHolidays = useMemo(() => {
    return Object.values(holidayMap).filter(h => {
      if (h.type !== 'government') return false;
      const dayOfWeek = getSchemaDayOfWeek(h.date);
      return teachingDays.includes(dayOfWeek);
    });
  }, [holidayMap, teachingDays]);

  const matrixDates = useMemo(() => {
    const dates = new Set<string>();
    matrixRecords.forEach(r => {
      if (r.date) {
        const dStr = r.date.split('T')[0];
        if (dStr) dates.add(dStr);
      }
    });

    if (matrixStartDate && matrixEndDate) {
      const holidays = getThaiHolidays(matrixStartDate, matrixEndDate);
      holidays.forEach(h => {
        if (h.type === 'government') {
          const dayOfWeek = getSchemaDayOfWeek(h.date);
          if (teachingDays.includes(dayOfWeek)) {
            dates.add(h.date);
          }
        }
      });
    }

    rangeDayNotes.forEach(dn => {
      dates.add(dn.date);
    });

    return Array.from(dates).sort();
  }, [matrixRecords, matrixStartDate, matrixEndDate, teachingDays, rangeDayNotes]);

  const matrixRecordMap = useMemo(() => {
    const map = new Map<string, string>();
    matrixRecords.forEach(r => {
      if (r.date && r.student_id !== undefined) {
        const dStr = r.date.split('T')[0];
        if (dStr) map.set(`${r.student_id}_${dStr}`, r.status);
      }
    });
    return map;
  }, [matrixRecords]);

  const matrixTimeMap = useMemo(() => {
    const map = new Map<string, string>();
    matrixRecords.forEach(r => {
      if (r.date && r.student_id !== undefined) {
        const dStr = r.date.split('T')[0];
        const ts = r.updated_at || r.created_at;
        if (dStr && ts) map.set(`${r.student_id}_${dStr}`, ts);
      }
    });
    return map;
  }, [matrixRecords]);

  const activeParsed = useMemo(() => {
    return selectedClassData ? parseClassroomName(selectedClassData.name) : null;
  }, [selectedClassData]);

  const todayClassroomIds = useMemo(() => {
    return new Set(todayEntries.filter(e => e.classroom_id).map(e => String(e.classroom_id)));
  }, [todayEntries]);

  const todayCount = useMemo(
    () => classrooms.filter(c => todayClassroomIds.has(String(c.id))).length,
    [classrooms, todayClassroomIds]
  );

  const pvchCount = useMemo(
    () => classrooms.filter(c => (c.curriculum_type || (c.name?.includes('ปวส') ? 'pvs' : 'pvch')) === 'pvch').length,
    [classrooms]
  );

  const pvsCount = useMemo(
    () => classrooms.filter(c => (c.curriculum_type || (c.name?.includes('ปวส') ? 'pvs' : 'pvch')) === 'pvs').length,
    [classrooms]
  );

  const filteredClassrooms = useMemo(() => {
    let list = classrooms;
    if (classFilter === 'today') {
      list = list.filter(c => todayClassroomIds.has(String(c.id)));
    } else if (classFilter === 'pvch') {
      list = list.filter(c => (c.curriculum_type || (c.name?.includes('ปวส') ? 'pvs' : 'pvch')) === 'pvch');
    } else if (classFilter === 'pvs') {
      list = list.filter(c => (c.curriculum_type || (c.name?.includes('ปวส') ? 'pvs' : 'pvch')) === 'pvs');
    }
    if (classSearch.trim()) {
      const q = classSearch.toLowerCase().trim();
      list = list.filter(c => c.name?.toLowerCase().includes(q));
    }
    return [...list].sort((a, b) => {
      const aToday = todayClassroomIds.has(String(a.id)) ? 1 : 0;
      const bToday = todayClassroomIds.has(String(b.id)) ? 1 : 0;
      return bToday - aToday;
    });
  }, [classrooms, classFilter, classSearch, todayClassroomIds]);

  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  const isPastDate = date < todayStr;
  const isToday = date === todayStr;

  const selectedDateWeekNumber = useMemo(() => {
    if (!semesterInfo?.semesterStartDate) return null;
    const start = new Date(semesterInfo.semesterStartDate);
    const current = new Date(date);
    const diffTime = current.getTime() - start.getTime();
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
    if (diffDays < 0) return null;
    const weekNum = Math.floor(diffDays / 7) + 1;
    return weekNum >= 1 && weekNum <= (semesterInfo.totalWeeks || 18) ? weekNum : null;
  }, [semesterInfo, date]);

  const formattedSelectedDate = new Date(date).toLocaleDateString('th-TH', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return {
    classrooms,
    loadingClassrooms,
    semesterInfo,
    todayEntries,
    students,
    attendance,
    setAttendance,
    baselineAttendance,
    checkedAtMap,
    setCheckedAtMap,
    attendanceData,
    loadingAttendance,
    attendanceRef,
    sectionGroups,
    hasMultipleSections,
    sharedBranch,
    activeSectionGroup,
    sectionScopedStudents,
    filteredStudents,
    visibleSectionGroups,
    sectionDailyStatsMap,
    overallDailyMarked,
    dailyStats,
    matrixRecords,
    loadingMatrix,
    historyData,
    loadingHistory,
    selectedClassData,
    lateToAbsentRatio,
    leaveToAbsentRatio,
    maxAllowedAbsences,
    getStudentStats,
    holidayMap,
    teachingDayGovHolidays,
    dayNotes,
    rangeDayNotes,
    selectedDateNote,
    matrixDates,
    matrixRecordMap,
    matrixTimeMap,
    activeParsed,
    todayCount,
    pvchCount,
    pvsCount,
    filteredClassrooms,
    todayStr,
    isPastDate,
    isToday,
    selectedDateWeekNumber,
    formattedSelectedDate,
  };
}

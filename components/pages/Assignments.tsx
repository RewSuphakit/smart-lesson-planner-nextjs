'use client';

import { useState, useMemo, useEffect, useDeferredValue } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';
import toast from '@/lib/toast';
import {
  ClipboardCheck,
  CheckCircle2,
  Clock,
  XCircle,
  MinusCircle,
  Search,
  Calendar,
  FileText,
  Settings2,
  Save,
  Loader2,
  ListChecks,
  Grid,
  Eye,
  EyeOff,
  CheckCheck,
} from 'lucide-react';
import ClassroomCardPicker from '@/components/ClassroomCardPicker';
import SectionSwitcher from '@/components/SectionSwitcher';
import { buildStudentSectionGroups } from '@/lib/studentSections';
import {
  resolveSubmissionStatus,
  type SubmissionStatusType,
} from '@/lib/submissionStatus';

export interface AssignmentClassroom {
  id: string | number;
  name: string;
  description?: string;
  student_count?: number;
  curriculum_type?: string;
  total_weeks?: number;
}

interface AssignmentLesson {
  lesson_number: number;
  lesson_name: string;
  assignment_title: string | null;
  assignment_desc: string | null;
  due_date: string | null;
  is_published: boolean;
  max_assignment_score: number;
  submitted_count: number;
  late_count: number;
  missing_count: number;
  excused_count: number;
  graded_count: number;
}

interface AssignmentStudent {
  id: number;
  student_code?: string | null;
  name: string;
  grade_level?: string | null;
  branch?: string | null;
  classroom_id?: number | null;
}

interface SubmissionRecord {
  student_id: number;
  lesson_number: number;
  submission_status: SubmissionStatusType;
  assignment_score: number | null;
  submitted_at: string | null;
  submission_note: string | null;
}

interface AssignmentsApiPayload {
  classroom: {
    id: number;
    name: string;
    curriculum_type: string;
    total_weeks: number;
    current_teaching_week: number;
  };
  students: AssignmentStudent[];
  assignments: AssignmentLesson[];
  submissions: SubmissionRecord[];
}

const STATUS_META: Record<
  SubmissionStatusType,
  { label: string; shortLabel: string; badgeClass: string; buttonActiveClass: string }
> = {
  submitted: {
    label: 'ส่งแล้ว',
    shortLabel: '✓',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
    buttonActiveClass: 'bg-emerald-600 text-white border-emerald-600 shadow-xs',
  },
  late: {
    label: 'ส่งช้า',
    shortLabel: 'ช้า',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
    buttonActiveClass: 'bg-amber-500 text-white border-amber-500 shadow-xs',
  },
  missing: {
    label: 'ค้างส่ง',
    shortLabel: '✕',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
    buttonActiveClass: 'bg-rose-600 text-white border-rose-600 shadow-xs',
  },
  excused: {
    label: 'ยกเว้น',
    shortLabel: '—',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    buttonActiveClass: 'bg-slate-600 text-white border-slate-600 shadow-xs',
  },
};

const NEXT_CYCLE_STATUS: Record<SubmissionStatusType, SubmissionStatusType> = {
  missing: 'submitted',
  submitted: 'late',
  late: 'excused',
  excused: 'missing',
};

export default function Assignments({
  initialClassrooms,
}: {
  initialClassrooms?: AssignmentClassroom[];
} = {}) {
  const queryClient = useQueryClient();

  const [selectedClass, setSelectedClass] = useState<string>('');
  const [viewMode, setViewMode] = useState<'checklist' | 'matrix'>('checklist');
  const [selectedLesson, setSelectedLesson] = useState<number>(1);
  const [selectedSectionKey, setSelectedSectionKey] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | SubmissionStatusType>('all');
  const deferredSearch = useDeferredValue(searchQuery);

  // Assignment metadata edit panel
  const [showMetaEditor, setShowMetaEditor] = useState(false);
  const [metaTitle, setMetaTitle] = useState('');
  const [metaDesc, setMetaDesc] = useState('');
  const [metaDueDate, setMetaDueDate] = useState('');
  const [metaMaxScore, setMetaMaxScore] = useState('10');
  const [metaPublished, setMetaPublished] = useState(true);

  // Note modal / inline draft per student
  const [editingNoteStudentId, setEditingNoteStudentId] = useState<number | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  // Query classrooms
  const { data: classrooms = initialClassrooms || [], isLoading: loadingClassrooms } = useQuery<AssignmentClassroom[]>({
    queryKey: ['classrooms'],
    queryFn: async () => {
      const res = await api.get('/classrooms');
      return res.data.data || [];
    },
    initialData: initialClassrooms && initialClassrooms.length > 0 ? initialClassrooms : undefined,
    staleTime: 5 * 60 * 1000,
  });

  // Query assignments tracker data for selected classroom
  const { data: trackerData, isLoading: loadingTracker } = useQuery<AssignmentsApiPayload>({
    queryKey: ['assignments', selectedClass],
    queryFn: async () => {
      const res = await api.get(`/assignments?classroom_id=${selectedClass}`);
      return res.data.data;
    },
    enabled: !!selectedClass,
    staleTime: 30 * 1000,
  });

  // Default selectedLesson to current_teaching_week when switching classroom
  useEffect(() => {
    setSelectedSectionKey('all');
    setStatusFilter('all');
    setSearchQuery('');
    setShowMetaEditor(false);
    setEditingNoteStudentId(null);
  }, [selectedClass]);

  useEffect(() => {
    if (trackerData?.classroom?.current_teaching_week) {
      setSelectedLesson(trackerData.classroom.current_teaching_week);
    }
  }, [trackerData?.classroom?.id, trackerData?.classroom?.current_teaching_week]);

  const students = useMemo(() => trackerData?.students || [], [trackerData?.students]);
  const assignments = useMemo(() => trackerData?.assignments || [], [trackerData?.assignments]);
  const currentAssignment = useMemo(
    () => assignments.find((a) => a.lesson_number === selectedLesson) || null,
    [assignments, selectedLesson]
  );

  // Sync metadata form when currentAssignment changes
  useEffect(() => {
    if (currentAssignment) {
      setMetaTitle(currentAssignment.assignment_title || '');
      setMetaDesc(currentAssignment.assignment_desc || '');
      setMetaDueDate(currentAssignment.due_date || '');
      setMetaMaxScore(String(currentAssignment.max_assignment_score ?? 10));
      setMetaPublished(currentAssignment.is_published !== false);
    }
  }, [currentAssignment]);

  // Index submissions by `${studentId}_${lessonNumber}`
  const submissionMap = useMemo(() => {
    const map = new Map<string, SubmissionRecord>();
    for (const sub of trackerData?.submissions || []) {
      map.set(`${sub.student_id}_${sub.lesson_number}`, sub);
    }
    return map;
  }, [trackerData?.submissions]);

  // Section grouping
  const { groups: sectionGroups, hasMultipleSections, sharedBranch } = useMemo(
    () => buildStudentSectionGroups(students),
    [students]
  );

  const activeSectionGroup = useMemo(
    () => (selectedSectionKey === 'all' ? null : sectionGroups.find((g) => g.key === selectedSectionKey) || null),
    [selectedSectionKey, sectionGroups]
  );

  const sectionScopedStudents = useMemo(() => {
    if (activeSectionGroup) return activeSectionGroup.students;
    if (sectionGroups.length > 0) return sectionGroups.flatMap((g) => g.students);
    return students;
  }, [activeSectionGroup, sectionGroups, students]);

  // Helper to resolve a student's submission state for a lesson
  const getStudentSubmission = (studentId: number, lessonNum: number) => {
    const rec = submissionMap.get(`${studentId}_${lessonNum}`);
    const status = resolveSubmissionStatus({
      submissionStatus: rec?.submission_status,
      assignmentScore: rec?.assignment_score,
    });
    return {
      status,
      score: rec?.assignment_score ?? null,
      submittedAt: rec?.submitted_at ?? null,
      note: rec?.submission_note ?? null,
    };
  };

  // Filtered students for Checklist view
  const filteredStudents = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return sectionScopedStudents.filter((s) => {
      const matchSearch =
        !q ||
        s.name.toLowerCase().includes(q) ||
        (s.student_code && s.student_code.toLowerCase().includes(q));
      if (!matchSearch) return false;
      if (statusFilter === 'all') return true;
      const rec = submissionMap.get(`${s.id}_${selectedLesson}`);
      const status = resolveSubmissionStatus({
        submissionStatus: rec?.submission_status,
        assignmentScore: rec?.assignment_score,
      });
      return status === statusFilter;
    });
  }, [sectionScopedStudents, deferredSearch, statusFilter, submissionMap, selectedLesson]);

  // Live summary counts for current lesson within active section
  const lessonSummary = useMemo(() => {
    let submitted = 0;
    let late = 0;
    let missing = 0;
    let excused = 0;
    for (const s of sectionScopedStudents) {
      const rec = submissionMap.get(`${s.id}_${selectedLesson}`);
      const status = resolveSubmissionStatus({
        submissionStatus: rec?.submission_status,
        assignmentScore: rec?.assignment_score,
      });
      if (status === 'submitted') submitted++;
      else if (status === 'late') late++;
      else if (status === 'excused') excused++;
      else missing++;
    }
    const total = sectionScopedStudents.length;
    const completed = submitted + late;
    const rate = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, submitted, late, missing, excused, completed, rate };
  }, [sectionScopedStudents, submissionMap, selectedLesson]);

  // Save assignment metadata mutation
  const saveMetaMutation = useMutation({
    mutationFn: async () => {
      return api.put('/assignments', {
        classroom_id: Number(selectedClass),
        lesson_number: selectedLesson,
        assignment_title: metaTitle.trim() || null,
        assignment_desc: metaDesc.trim() || null,
        due_date: metaDueDate || null,
        max_assignment_score: metaMaxScore === '' ? 0 : Number(metaMaxScore),
        is_published: metaPublished,
      });
    },
    onSuccess: () => {
      toast.success('บันทึกข้อมูลชิ้นงานเรียบร้อย');
      setShowMetaEditor(false);
      queryClient.invalidateQueries({ queryKey: ['assignments', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['scores-matrix-data', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['grades', selectedClass] });
    },
    onError: () => {
      toast.error('บันทึกข้อมูลชิ้นงานไม่สำเร็จ');
    },
  });

  // Update submission(s) mutation with optimistic cache update
  const updateSubmissionsMutation = useMutation({
    mutationFn: async (
      items: Array<{
        student_id: number;
        lesson_number: number;
        submission_status: SubmissionStatusType;
        assignment_score?: number | null;
        submission_note?: string | null;
      }>
    ) => {
      return api.post('/assignments', {
        classroom_id: Number(selectedClass),
        submissions: items,
      });
    },
    onMutate: async (items) => {
      await queryClient.cancelQueries({ queryKey: ['assignments', selectedClass] });
      const previous = queryClient.getQueryData<AssignmentsApiPayload>(['assignments', selectedClass]);
      if (previous) {
        const nextSubmissions = [...previous.submissions];
        const idxMap = new Map(
          nextSubmissions.map((sub, i) => [`${sub.student_id}_${sub.lesson_number}`, i])
        );
        const nowIso = new Date().toISOString();

        for (const item of items) {
          const key = `${item.student_id}_${item.lesson_number}`;
          const existingIdx = idxMap.get(key);
          if (existingIdx !== undefined) {
            const prevSub = nextSubmissions[existingIdx];
            nextSubmissions[existingIdx] = {
              ...prevSub,
              submission_status: item.submission_status,
              assignment_score:
                item.assignment_score !== undefined ? item.assignment_score : prevSub.assignment_score,
              submission_note:
                item.submission_note !== undefined ? item.submission_note : prevSub.submission_note,
              submitted_at:
                item.submission_status === 'submitted' || item.submission_status === 'late'
                  ? prevSub.submitted_at || nowIso
                  : null,
            };
          } else {
            idxMap.set(key, nextSubmissions.length);
            nextSubmissions.push({
              student_id: item.student_id,
              lesson_number: item.lesson_number,
              submission_status: item.submission_status,
              assignment_score: item.assignment_score ?? null,
              submission_note: item.submission_note ?? null,
              submitted_at:
                item.submission_status === 'submitted' || item.submission_status === 'late' ? nowIso : null,
            });
          }
        }

        queryClient.setQueryData<AssignmentsApiPayload>(['assignments', selectedClass], {
          ...previous,
          submissions: nextSubmissions,
        });
      }
      return { previous };
    },
    onError: (_err, _items, context) => {
      if (context?.previous) {
        queryClient.setQueryData(['assignments', selectedClass], context.previous);
      }
      toast.error('อัปเดตสถานะไม่สำเร็จ');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['assignments', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['scores-matrix-data', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['grades', selectedClass] });
    },
  });

  const handleStatusChange = (
    studentId: number,
    lessonNum: number,
    nextStatus: SubmissionStatusType
  ) => {
    updateSubmissionsMutation.mutate([
      {
        student_id: studentId,
        lesson_number: lessonNum,
        submission_status: nextStatus,
      },
    ]);
  };

  const handleScoreBlur = (studentId: number, lessonNum: number, rawVal: string) => {
    const trimmed = rawVal.trim();
    const cur = getStudentSubmission(studentId, lessonNum);
    const nextScore = trimmed === '' ? null : Number(trimmed);
    if (trimmed !== '' && isNaN(nextScore as number)) return;
    if (nextScore === cur.score) return;

    const maxScore = currentAssignment?.max_assignment_score ?? 10;
    const clampedScore =
      nextScore !== null ? Math.min(Math.max(0, nextScore), maxScore > 0 ? maxScore : 999) : null;

    const nextStatus: SubmissionStatusType =
      clampedScore !== null && clampedScore > 0 && cur.status === 'missing'
        ? 'submitted'
        : cur.status;

    updateSubmissionsMutation.mutate([
      {
        student_id: studentId,
        lesson_number: lessonNum,
        submission_status: nextStatus,
        assignment_score: clampedScore,
      },
    ]);
  };

  const handleSaveNote = (studentId: number) => {
    const cur = getStudentSubmission(studentId, selectedLesson);
    updateSubmissionsMutation.mutate([
      {
        student_id: studentId,
        lesson_number: selectedLesson,
        submission_status: cur.status,
        submission_note: noteDraft.trim() || null,
      },
    ]);
    setEditingNoteStudentId(null);
  };

  const handleMarkAllVisibleSubmitted = () => {
    const targets = filteredStudents
      .filter((s) => getStudentSubmission(s.id, selectedLesson).status === 'missing')
      .map((s) => ({
        student_id: s.id,
        lesson_number: selectedLesson,
        submission_status: 'submitted' as SubmissionStatusType,
      }));

    if (targets.length === 0) {
      toast.info('นักเรียนในรายการนี้ส่งงานครบแล้ว');
      return;
    }

    updateSubmissionsMutation.mutate(targets, {
      onSuccess: () => {
        toast.success(`เช็คส่งงานแล้ว ${targets.length} คน`);
      },
    });
  };

  if (loadingClassrooms) {
    return (
      <div className="space-y-4">
        {[1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-20 rounded-2xl" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in-up">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-white shadow-sm">
              <ClipboardCheck className="w-5 h-5" />
            </span>
            ติดตามสถานะการส่งงาน
          </h1>
          <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">
            เช็คสถานะ ส่งแล้ว / ส่งช้า / ค้างส่ง / ยกเว้น รายสัปดาห์ พร้อมเชื่อมข้อมูลไปยัง Student Portal และ LINE Bot
          </p>
        </div>

        {selectedClass && (
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="form-input py-1.5 px-3 text-xs font-semibold w-52"
              aria-label="เลือกห้องเรียน"
            >
              <option value="">-- เปลี่ยนห้องเรียน --</option>
              {classrooms.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setViewMode('checklist')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  viewMode === 'checklist'
                    ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-800'
                }`}
              >
                <ListChecks className="w-3.5 h-3.5" />
                เช็ครายงานสัปดาห์
              </button>
              <button
                type="button"
                onClick={() => setViewMode('matrix')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  viewMode === 'matrix'
                    ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-800'
                }`}
              >
                <Grid className="w-3.5 h-3.5" />
                ตารางรวมทั้งเทอม
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Classroom Picker */}
      {!selectedClass ? (
        <ClassroomCardPicker
          classrooms={classrooms}
          onSelect={setSelectedClass}
          title="เลือกห้องเรียนเพื่อติดตามการส่งงาน"
          subtitle="คลิกเลือกห้องเรียนที่ต้องการเช็คสถานะ ส่งแล้ว / ส่งช้า / ค้างส่ง"
          icon={<ClipboardCheck className="w-6 h-6" />}
          themeColor="indigo"
          actionText="เปิดติดตามส่งงานห้องนี้"
        />
      ) : loadingTracker ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-24 rounded-2xl" />
          ))}
        </div>
      ) : (
        <>
          {/* Section Switcher (if multi-section classroom) */}
          {hasMultipleSections && (
            <SectionSwitcher
              sectionGroups={sectionGroups}
              selectedSectionKey={selectedSectionKey}
              onSelectSection={setSelectedSectionKey}
              totalStudentsCount={students.length}
              sharedBranch={sharedBranch}
            />
          )}

          {viewMode === 'checklist' ? (
            <>
              {/* Summary Stat Cards for Selected Week */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="glass p-4 rounded-2xl border border-indigo-100/70">
                  <p className="text-xs font-medium text-slate-500">ส่งแล้วทั้งหมด (สัปดาห์ {selectedLesson})</p>
                  <p className="text-2xl font-extrabold text-emerald-600 mt-1">
                    {lessonSummary.completed} / {lessonSummary.total}
                    <span className="text-xs font-semibold text-slate-500 ml-1.5">
                      ({lessonSummary.rate}%)
                    </span>
                  </p>
                </div>
                <div className="glass p-4 rounded-2xl border border-emerald-100">
                  <p className="text-xs font-medium text-slate-500">ส่งตรงเวลา</p>
                  <p className="text-2xl font-extrabold text-emerald-700 mt-1">{lessonSummary.submitted} คน</p>
                </div>
                <div className="glass p-4 rounded-2xl border border-amber-100">
                  <p className="text-xs font-medium text-slate-500">ส่งช้า</p>
                  <p className="text-2xl font-extrabold text-amber-600 mt-1">{lessonSummary.late} คน</p>
                </div>
                <div className="glass p-4 rounded-2xl border border-rose-100">
                  <p className="text-xs font-medium text-slate-500">ค้างส่ง</p>
                  <p className="text-2xl font-extrabold text-rose-600 mt-1">{lessonSummary.missing} คน</p>
                </div>
              </div>

              {/* Assignment Selector & Details Card */}
              <div className="glass p-5 rounded-2xl border border-indigo-100 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
                    <div className="w-full sm:w-80">
                      <label className="block text-xs font-bold text-indigo-800 mb-1">
                        เลือกสัปดาห์ / ชิ้นงาน
                      </label>
                      <select
                        value={selectedLesson}
                        onChange={(e) => setSelectedLesson(Number(e.target.value))}
                        className="form-input bg-white border-indigo-200 text-sm font-medium"
                      >
                        {assignments.map((a) => (
                          <option key={a.lesson_number} value={a.lesson_number}>
                            สัปดาห์ที่ {a.lesson_number}: {a.assignment_title || a.lesson_name}
                            {a.due_date ? ` (ส่ง ${a.due_date})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-0 sm:pt-5">
                      {currentAssignment?.due_date && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-semibold">
                          <Calendar className="w-3.5 h-3.5" />
                          กำหนดส่ง: {currentAssignment.due_date}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
                        คะแนนเต็ม: {currentAssignment?.max_assignment_score ?? 10}
                      </span>
                      {currentAssignment && !currentAssignment.is_published && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-100 text-slate-600 border border-slate-200 text-xs font-semibold">
                          <EyeOff className="w-3.5 h-3.5" /> ซ่อนจาก Student Portal
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowMetaEditor((v) => !v)}
                      className="btn bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Settings2 className="w-3.5 h-3.5" />
                      {showMetaEditor ? 'ซ่อนตั้งค่างาน' : 'ตั้งค่าชื่องาน / วันส่ง'}
                    </button>
                    <button
                      type="button"
                      onClick={handleMarkAllVisibleSubmitted}
                      disabled={updateSubmissionsMutation.isPending || lessonSummary.missing === 0}
                      className="btn bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs"
                    >
                      <CheckCheck className="w-4 h-4" />
                      เช็คส่งแล้วทุกคนที่ค้าง
                    </button>
                  </div>
                </div>

                {currentAssignment?.assignment_desc && !showMetaEditor && (
                  <p className="text-xs text-slate-600 bg-slate-50/80 rounded-xl px-3.5 py-2.5 border border-slate-200/70">
                    <span className="font-semibold text-slate-700">รายละเอียดงาน: </span>
                    {currentAssignment.assignment_desc}
                  </p>
                )}

                {/* Inline Assignment Metadata Editor */}
                {showMetaEditor && (
                  <div className="pt-4 border-t border-indigo-100 space-y-3 animate-fade-in">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          ชื่อชิ้นงาน / ใบงาน (แสดงให้นักเรียนเห็น)
                        </label>
                        <input
                          type="text"
                          value={metaTitle}
                          onChange={(e) => setMetaTitle(e.target.value)}
                          placeholder={currentAssignment?.lesson_name || `ใบงานสัปดาห์ที่ ${selectedLesson}`}
                          className="form-input text-sm"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">กำหนดส่ง</label>
                          <input
                            type="date"
                            value={metaDueDate}
                            onChange={(e) => setMetaDueDate(e.target.value)}
                            className="form-input text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">คะแนนเต็ม</label>
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            value={metaMaxScore}
                            onChange={(e) => setMetaMaxScore(e.target.value)}
                            className="form-input text-xs text-center font-bold"
                          />
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        คำชี้แจง / รายละเอียดงาน
                      </label>
                      <textarea
                        rows={2}
                        value={metaDesc}
                        onChange={(e) => setMetaDesc(e.target.value)}
                        placeholder="เช่น ส่งไฟล์ PDF หรือตรวจสมุดท้ายคาบ..."
                        className="form-input text-xs"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={metaPublished}
                          onChange={(e) => setMetaPublished(e.target.checked)}
                          className="w-4 h-4 rounded border-indigo-300 text-indigo-600"
                        />
                        {metaPublished ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700">
                            <Eye className="w-3.5 h-3.5" /> แสดงชิ้นงานนี้ใน Student Portal และ LINE Bot
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-slate-500">
                            <EyeOff className="w-3.5 h-3.5" /> ซ่อนชิ้นงานนี้ชั่วคราว
                          </span>
                        )}
                      </label>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowMetaEditor(false)}
                          className="btn bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs"
                        >
                          ยกเลิก
                        </button>
                        <button
                          type="button"
                          onClick={() => saveMetaMutation.mutate()}
                          disabled={saveMetaMutation.isPending}
                          className="btn btn-primary text-xs flex items-center gap-1.5"
                        >
                          {saveMetaMutation.isPending ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Save className="w-3.5 h-3.5" />
                          )}
                          บันทึกข้อมูลงาน
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Filter & Search Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative w-full sm:w-72">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ค้นหาชื่อหรือรหัสนักเรียน..."
                    className="form-input pl-10 text-sm"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                  {(
                    [
                      ['all', `ทั้งหมด (${lessonSummary.total})`],
                      ['missing', `ค้างส่ง (${lessonSummary.missing})`],
                      ['submitted', `ส่งแล้ว (${lessonSummary.submitted})`],
                      ['late', `ส่งช้า (${lessonSummary.late})`],
                      ['excused', `ยกเว้น (${lessonSummary.excused})`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setStatusFilter(key)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                        statusFilter === key
                          ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-800'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Student Checklist Table */}
              <div className="glass rounded-2xl border border-indigo-100 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="bg-indigo-50/70 dark:bg-slate-800/80 border-b border-indigo-100 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300">
                        <th className="p-3 w-32">รหัสนักเรียน</th>
                        <th className="p-3">ชื่อ-นามสกุล</th>
                        <th className="p-3 text-center w-80">สถานะการส่งงาน</th>
                        <th className="p-3 text-center w-28">คะแนน ({currentAssignment?.max_assignment_score ?? 10})</th>
                        <th className="p-3 w-44">หมายเหตุ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredStudents.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="p-10 text-center text-slate-500 text-sm">
                            ไม่พบนักเรียนที่ตรงกับเงื่อนไข
                          </td>
                        </tr>
                      ) : (
                        filteredStudents.map((student) => {
                          const sub = getStudentSubmission(student.id, selectedLesson);
                          const isEditingNote = editingNoteStudentId === student.id;

                          return (
                            <tr
                              key={student.id}
                              className="hover:bg-indigo-50/30 dark:hover:bg-slate-800/40 transition-colors"
                            >
                              <td className="p-3 font-mono text-xs text-slate-500">
                                {student.student_code || '-'}
                              </td>
                              <td className="p-3">
                                <div className="font-semibold text-slate-800 dark:text-slate-100">
                                  {student.name}
                                </div>
                                {student.grade_level && (
                                  <span className="inline-block mt-0.5 text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold">
                                    {student.grade_level}
                                  </span>
                                )}
                              </td>
                              <td className="p-3">
                                <div className="flex items-center justify-center gap-1 flex-wrap">
                                  {(
                                    [
                                      ['submitted', 'ส่งแล้ว', CheckCircle2],
                                      ['late', 'ส่งช้า', Clock],
                                      ['missing', 'ค้างส่ง', XCircle],
                                      ['excused', 'ยกเว้น', MinusCircle],
                                    ] as const
                                  ).map(([stKey, label, Icon]) => {
                                    const active = sub.status === stKey;
                                    return (
                                      <button
                                        key={stKey}
                                        type="button"
                                        onClick={() => handleStatusChange(student.id, selectedLesson, stKey)}
                                        className={`px-2 py-1 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1 transition-all ${
                                          active
                                            ? STATUS_META[stKey].buttonActiveClass
                                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                                        }`}
                                      >
                                        <Icon className="w-3 h-3" />
                                        {label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </td>
                              <td className="p-3 text-center">
                                <input
                                  key={`${student.id}_${selectedLesson}_${sub.score ?? 'null'}`}
                                  type="number"
                                  step="0.5"
                                  min="0"
                                  max={currentAssignment?.max_assignment_score || 999}
                                  defaultValue={sub.score ?? ''}
                                  onBlur={(e) => handleScoreBlur(student.id, selectedLesson, e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') e.currentTarget.blur();
                                  }}
                                  placeholder="-"
                                  className="form-input w-20 py-1 text-center text-xs font-bold"
                                  aria-label={`คะแนนงานของ ${student.name}`}
                                />
                              </td>
                              <td className="p-3 text-xs">
                                {isEditingNote ? (
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="text"
                                      value={noteDraft}
                                      onChange={(e) => setNoteDraft(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') handleSaveNote(student.id);
                                        if (e.key === 'Escape') setEditingNoteStudentId(null);
                                      }}
                                      placeholder="หมายเหตุ..."
                                      className="form-input py-1 px-2 text-xs"
                                      autoFocus
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleSaveNote(student.id)}
                                      className="px-2 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold"
                                    >
                                      บันทึก
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingNoteStudentId(student.id);
                                      setNoteDraft(sub.note || '');
                                    }}
                                    className="text-left text-slate-500 hover:text-indigo-600 inline-flex items-center gap-1 truncate max-w-[160px]"
                                    title={sub.note || 'เพิ่มหมายเหตุ'}
                                  >
                                    <FileText className="w-3 h-3 shrink-0" />
                                    <span className="truncate">{sub.note || 'เพิ่มหมายเหตุ...'}</span>
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
            /* Matrix Overview View */
            <div className="glass rounded-2xl border border-indigo-100 overflow-hidden">
              <div className="p-4 border-b border-indigo-100 flex flex-wrap items-center justify-between gap-2 bg-indigo-50/50">
                <p className="text-xs font-semibold text-slate-700">
                  คลิกที่ช่องสถานะเพื่อสลับวนลำดับ: <span className="text-rose-600">ค้างส่ง</span> →{' '}
                  <span className="text-emerald-600">ส่งแล้ว</span> →{' '}
                  <span className="text-amber-600">ส่งช้า</span> →{' '}
                  <span className="text-slate-600">ยกเว้น</span>
                </p>
                <div className="relative w-full sm:w-64">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ค้นหานักเรียน..."
                    className="form-input pl-9 py-1.5 text-xs"
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800 border-b border-indigo-100 text-slate-600">
                      <th className="p-2.5 sticky left-0 bg-slate-50 dark:bg-slate-800 z-10 border-r border-indigo-100 min-w-[180px] text-left">
                        นักเรียน
                      </th>
                      {assignments.map((a) => (
                        <th
                          key={a.lesson_number}
                          className="p-2 text-center border-r border-indigo-50 min-w-[54px]"
                          title={a.assignment_title || a.lesson_name}
                        >
                          W{a.lesson_number}
                        </th>
                      ))}
                      <th className="p-2.5 text-center bg-indigo-50/70 font-bold text-indigo-800 min-w-[74px]">
                        ส่งครบ
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {sectionScopedStudents
                      .filter((s) => {
                        const q = deferredSearch.trim().toLowerCase();
                        return (
                          !q ||
                          s.name.toLowerCase().includes(q) ||
                          (s.student_code && s.student_code.toLowerCase().includes(q))
                        );
                      })
                      .map((student) => {
                        let doneCount = 0;
                        let countableWeeks = 0;

                        return (
                          <tr key={student.id} className="hover:bg-indigo-50/30">
                            <td className="p-2.5 sticky left-0 bg-white dark:bg-slate-900 z-10 border-r border-indigo-100 font-semibold text-slate-800 dark:text-slate-100">
                              <div className="truncate max-w-[170px]" title={student.name}>
                                {student.name}
                              </div>
                              <div className="text-[10px] font-mono text-slate-400">
                                {student.student_code || '-'}
                              </div>
                            </td>
                            {assignments.map((a) => {
                              const sub = getStudentSubmission(student.id, a.lesson_number);
                              if (sub.status !== 'excused') {
                                countableWeeks++;
                                if (sub.status === 'submitted' || sub.status === 'late') {
                                  doneCount++;
                                }
                              }
                              const meta = STATUS_META[sub.status];
                              return (
                                <td key={a.lesson_number} className="p-1.5 text-center border-r border-indigo-50">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleStatusChange(
                                        student.id,
                                        a.lesson_number,
                                        NEXT_CYCLE_STATUS[sub.status]
                                      )
                                    }
                                    title={`${student.name} — W${a.lesson_number}: ${meta.label} (คลิกเพื่อเปลี่ยน)`}
                                    className={`w-9 h-7 rounded-lg border text-[11px] font-bold transition-transform hover:scale-105 ${meta.badgeClass}`}
                                  >
                                    {meta.shortLabel}
                                  </button>
                                </td>
                              );
                            })}
                            <td className="p-2 text-center font-bold bg-indigo-50/40 text-indigo-700">
                              {countableWeeks > 0 ? Math.round((doneCount / countableWeeks) * 100) : 100}%
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

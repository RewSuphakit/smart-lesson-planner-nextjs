'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';
import { useSemester } from '@/context/SemesterContext';
import { matchInitialClassroomsForSemester } from '@/lib/classroom';
import { UploadCloud, Table } from 'lucide-react';
import toast from '@/lib/toast';
import {
  TIMETABLE_DAYS,
  PERIOD_TIMES,
  TIME_SLOTS,
  TimetableUploadModal,
  TimetableEntryModal,
  type ApiError,
  type TimetableEntry,
  type TimetableSummaryItem,
  type HoverTooltip,
  type TimetableFormState,
} from './schedule/index';

export interface ScheduleClassroomOption {
  id: string | number;
  name: string;
  semester_id?: number | null;
  semester_start_date?: string | null;
  semester_end_date?: string | null;
  total_weeks?: number;
}

export default function Schedule({
  initialClassrooms,
  initialTimetable,
}: {
  initialClassrooms?: ScheduleClassroomOption[];
  initialTimetable?: {
    semesterId?: number | null;
    entries: TimetableEntry[];
    summary: TimetableSummaryItem[];
  };
} = {}) {
  const queryClient = useQueryClient();
  const { activeSemester } = useSemester();

  const invalidateAllTimetableQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['timetable-schedule'] });
    queryClient.invalidateQueries({ queryKey: ['timetable'] });
    queryClient.invalidateQueries({ queryKey: ['timetable-classroom-options'] });
    queryClient.invalidateQueries({ queryKey: ['timetable-all'] });
  };

  // Weekly timetable modal states
  const [showTimetableModal, setShowTimetableModal] = useState(false);
  const [editTimetableTarget, setEditTimetableTarget] = useState<TimetableEntry | null>(null);
  const [timetableForm, setTimetableForm] = useState<TimetableFormState>({
    day_of_week: 0,
    start_period: 1,
    end_period: 1,
    start_time: '08:00',
    end_time: '09:00',
    subject_code: '',
    subject_name: '',
    room: '',
    group_name: '',
    instructor: '',
    entry_type: 'lecture',
    color: '#3b82f6',
    classroom_id: '' as string | number,
  });

  const isFormHomeroom =
    timetableForm.entry_type === 'homeroom' ||
    Number(timetableForm.start_period) === 0 ||
    Boolean(timetableForm.subject_name?.includes('เสาธง')) ||
    Boolean(timetableForm.subject_name?.includes('โฮมรูม')) ||
    Boolean(timetableForm.subject_name?.includes('เข้าแถว'));

  const [showUpload, setShowUpload] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);

  const [draggedEntry, setDraggedEntry] = useState<TimetableEntry | null>(null);
  const [dragType, setDragType] = useState<string | null>(null);
  const [dragOverCell, setDragOverCell] = useState<string | null>(null);
  const dragOverCellRef = useRef<string | null>(null);

  const updateDragOverCell = useCallback((nextCell: string | null) => {
    if (dragOverCellRef.current !== nextCell) {
      dragOverCellRef.current = nextCell;
      setDragOverCell(nextCell);
    }
  }, []);
  const [hoverTooltip, setHoverTooltip] = useState<HoverTooltip | null>(null);

  useEffect(() => {
    const handleScroll = () => {
      setHoverTooltip(null);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
    };
  }, []);

  // ─── Query: ดึงข้อมูลห้องเรียน ───
  const matchedInitialClassrooms = matchInitialClassroomsForSemester(initialClassrooms, activeSemester?.id);
  const { data: classroomsList = matchedInitialClassrooms || [] } = useQuery<ScheduleClassroomOption[]>({
    queryKey: ['classrooms', activeSemester?.id ?? 'active'],
    queryFn: async () => {
      const url = activeSemester?.id ? `/classrooms?semester_id=${activeSemester.id}` : '/classrooms';
      const res = await api.get(url);
      return res.data.data || [];
    },
    initialData: matchedInitialClassrooms,
    staleTime: 5 * 60 * 1000,
  });

  // ─── Query: ดึงข้อมูลตารางเรียนรายสัปดาห์ (Timetable) ───
  const isInitialTimetableMatch =
    Boolean(initialTimetable) &&
    (!activeSemester?.id || initialTimetable?.semesterId === activeSemester.id);

  const { data: timetableData = { entries: [], summary: [] }, isLoading: loadingTimetable } = useQuery<{
    entries: TimetableEntry[];
    summary: TimetableSummaryItem[];
  }>({
    queryKey: ['timetable-schedule', activeSemester?.id ?? 'active'],
    queryFn: async () => {
      const url = activeSemester?.id ? `/timetable?semester_id=${activeSemester.id}` : '/timetable';
      const res = await api.get(url);
      const data = res.data.data || {};
      return {
        entries: Array.isArray(data.entries) ? data.entries : (Array.isArray(data) ? data : []),
        summary: Array.isArray(data.summary) ? data.summary : [],
      };
    },
    initialData: isInitialTimetableMatch && initialTimetable
      ? { entries: initialTimetable.entries, summary: initialTimetable.summary }
      : undefined,
    staleTime: 60 * 1000,
  });

  const rawEntries = (timetableData as { entries?: TimetableEntry[] })?.entries;
  const timetableEntries: TimetableEntry[] = Array.isArray(rawEntries)
    ? rawEntries
    : Array.isArray(timetableData)
      ? (timetableData as unknown as TimetableEntry[])
      : [];

  const rawSummary = (timetableData as { summary?: TimetableSummaryItem[] })?.summary;
  const timetableSummary: TimetableSummaryItem[] = Array.isArray(rawSummary)
    ? rawSummary
    : [];

  const loading = loadingTimetable;

  const openCreateTimetable = (dayIdx: number, periodId: number | string) => {
    const period = typeof periodId === 'number' ? periodId : 1;
    const defaultTime = PERIOD_TIMES[period] || { start: '08:00', end: '09:00' };

    setEditTimetableTarget(null);
    setTimetableForm({
      day_of_week: dayIdx,
      start_period: period,
      end_period: period,
      start_time: defaultTime.start,
      end_time: defaultTime.end,
      subject_code: '',
      subject_name: period === 0 ? 'กิจกรรมหน้าเสาธง' : '',
      room: '',
      group_name: '',
      instructor: '',
      entry_type: period === 0 ? 'homeroom' : 'lecture',
      color: period === 0 ? '#f43f5e' : '#3b82f6',
      classroom_id: '',
    });
    setShowTimetableModal(true);
  };

  const openEditTimetable = (entry: TimetableEntry) => {
    setEditTimetableTarget(entry);
    setTimetableForm({
      day_of_week: entry.day_of_week,
      start_period: entry.start_period,
      end_period: entry.end_period,
      start_time: entry.start_time || PERIOD_TIMES[entry.start_period]?.start || '08:00',
      end_time: entry.end_time || PERIOD_TIMES[entry.end_period]?.end || '09:00',
      subject_code: entry.subject_code || '',
      subject_name: entry.subject_name || '',
      room: entry.room || '',
      group_name: entry.group_name || '',
      instructor: entry.instructor || '',
      entry_type: (entry.entry_type === 'theory' ? 'lecture' : entry.entry_type) || 'lecture',
      color: entry.color || '#3b82f6',
      classroom_id: entry.classroom_id !== null && entry.classroom_id !== undefined ? entry.classroom_id : '',
    });
    setShowTimetableModal(true);
  };

  const handlePeriodChange = (field: 'start_period' | 'end_period', val: number) => {
    setTimetableForm(prev => {
      const nextForm = { ...prev, [field]: val };

      if (field === 'start_period' && nextForm.start_period > nextForm.end_period) {
        nextForm.end_period = nextForm.start_period;
      } else if (field === 'end_period' && nextForm.end_period < nextForm.start_period) {
        nextForm.start_period = nextForm.end_period;
      }

      const startT = PERIOD_TIMES[nextForm.start_period]?.start;
      const endT = PERIOD_TIMES[nextForm.end_period]?.end;

      if (startT) nextForm.start_time = startT;
      if (endT) nextForm.end_time = endT;

      return nextForm;
    });
  };

  // ─── Mutation: จัดการคาบเรียนตารางเรียนรายสัปดาห์ (Timetable Entry) ───
  const timetableMutation = useMutation({
    mutationFn: async (payload: Record<string, unknown>) => {
      if (editTimetableTarget) {
        return api.put(`/timetable/${editTimetableTarget.id}`, payload);
      } else {
        return api.post('/timetable', payload);
      }
    },
    onSuccess: () => {
      toast.success(editTimetableTarget ? 'อัปเดตคาบเรียนเรียบร้อย' : 'เพิ่มคาบเรียนเรียบร้อย');
      setShowTimetableModal(false);
      setEditTimetableTarget(null);
      invalidateAllTimetableQueries();
    },
    onError: (err: ApiError) => {
      toast.error(err.response?.data?.message || 'บันทึกคาบเรียนไม่สำเร็จ');
    },
  });

  const handleTimetableSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const isHomeroomOrFlagpole =
      timetableForm.entry_type === 'homeroom' ||
      Number(timetableForm.start_period) === 0 ||
      timetableForm.subject_name?.includes('เสาธง') ||
      timetableForm.subject_name?.includes('โฮมรูม') ||
      timetableForm.subject_name?.includes('เข้าแถว');

    if (!isHomeroomOrFlagpole && !timetableForm.subject_code.trim()) {
      return toast.error('กรุณากรอกรหัสวิชา');
    }
    if (!timetableForm.subject_code.trim() && !timetableForm.subject_name.trim()) {
      if (editTimetableTarget) {
        if (window.confirm('คุณลบชื่อวิชา/กิจกรรมออก ต้องการลบคาบนี้ออกจากตารางสอนใช่หรือไม่?')) {
          deleteTimetableMutation.mutate(editTimetableTarget.id);
          return;
        }
      }
      return toast.error('กรุณากรอกรหัสวิชา หรือชื่อกิจกรรม');
    }
    if (Number(timetableForm.start_period) > Number(timetableForm.end_period)) return toast.error('คาบเรียนสิ้นสุดต้องไม่น้อยกว่าคาบเรียนเริ่มต้น');
    if (timetableForm.start_time >= timetableForm.end_time) return toast.error('เวลาสิ้นสุดต้องมากกว่าเวลาเริ่มต้น');

    const payload = {
      day_of_week: Number(timetableForm.day_of_week),
      start_period: Number(timetableForm.start_period),
      end_period: Number(timetableForm.end_period),
      start_time: timetableForm.start_time,
      end_time: timetableForm.end_time,
      subject_code: timetableForm.subject_code.trim() || null,
      subject_name: timetableForm.subject_name.trim() || null,
      room: timetableForm.room.trim() || null,
      group_name: timetableForm.group_name.trim() || null,
      instructor: timetableForm.instructor.trim() || null,
      entry_type: timetableForm.entry_type,
      color: timetableForm.color || null,
      classroom_id: isHomeroomOrFlagpole ? null : (timetableForm.classroom_id ? Number(timetableForm.classroom_id) : null),
    };

    timetableMutation.mutate(payload);
  };

  // ─── Mutation: ลบคาบเรียนจากตารางเรียน ───
  const deleteTimetableMutation = useMutation({
    mutationFn: async (id: string | number) => {
      return api.delete(`/timetable/${id}`);
    },
    onSuccess: () => {
      toast.success('ลบคาบเรียนแล้ว');
      setShowTimetableModal(false);
      setEditTimetableTarget(null);
      invalidateAllTimetableQueries();
    },
    onError: () => {
      toast.error('ลบคาบเรียนไม่สำเร็จ');
    },
  });

  const handleDeleteTimetableEntry = () => {
    if (!editTimetableTarget) return;
    if (!window.confirm('ต้องการลบคาบเรียนนี้ใช่หรือไม่?')) return;
    deleteTimetableMutation.mutate(editTimetableTarget.id);
  };

  // ─── Mutation: อัพโหลดไฟล์ตารางสอน ───
  const timetableUploadMutation = useMutation({
    mutationFn: async (formData: FormData) => {
      return api.post('/timetable/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
    },
    onSuccess: (res) => {
      toast.success(res.data.message || 'อัพโหลดสำเร็จ');
      setShowUpload(false);
      setUploadFile(null);
      invalidateAllTimetableQueries();
    },
    onError: (err: ApiError) => {
      toast.error(err.response?.data?.message || 'อัพโหลดไม่สำเร็จ กรุณาตรวจสอบรูปแบบไฟล์');
    },
  });

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) return toast.error('กรุณาเลือกไฟล์');

    const formData = new FormData();

    if (uploadFile.name.endsWith('.xlsx') || uploadFile.name.endsWith('.xls')) {
      try {
        const XLSX = await import('xlsx');
        const arrayBuffer = await uploadFile.arrayBuffer();
        const wb = XLSX.read(arrayBuffer, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const csvString = XLSX.utils.sheet_to_csv(ws);
        const csvBlob = new Blob(['\uFEFF' + csvString], { type: 'text/csv' });
        const convertedFile = new File([csvBlob], uploadFile.name.replace(/\.xlsx?$/i, '.csv'), { type: 'text/csv' });
        formData.append('file', convertedFile);
      } catch (err) {
        console.warn('Could not convert xlsx, falling back to original file:', err);
        formData.append('file', uploadFile);
      }
    } else {
      formData.append('file', uploadFile);
    }

    formData.append('replace', 'true');
    timetableUploadMutation.mutate(formData);
  };

  // ─── Mutation: ล้างข้อมูลตารางเรียน ───
  const clearTimetableMutation = useMutation({
    mutationFn: async () => {
      return api.delete('/timetable');
    },
    onSuccess: () => {
      toast.success('ล้างตารางสอนแล้ว');
      invalidateAllTimetableQueries();
    },
    onError: () => {
      toast.error('ทำรายการไม่สำเร็จ');
    },
  });

  const clearTimetable = () => {
    if (!window.confirm('ต้องการลบตารางสอนทั้งหมดใช่หรือไม่?')) return;
    clearTimetableMutation.mutate();
  };

  const handleDragStart = (e: React.DragEvent, entry: TimetableEntry, type = 'move') => {
    setDraggedEntry(entry);
    setDragType(type);
    e.dataTransfer.effectAllowed = 'move';
    if (type === 'move') {
      const target = e.target as HTMLElement;
      setTimeout(() => { if (target) target.style.opacity = '0.5'; }, 0);
    }
  };

  const handleDragEnd = (e: React.DragEvent) => {
    const target = e.target as HTMLElement;
    if (target) target.style.opacity = '1';
    setDraggedEntry(null);
    setDragType(null);
    updateDragOverCell(null);
  };

  const handleDragOver = (e: React.DragEvent, dayIdx: number, slotId: string | number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    updateDragOverCell(`${dayIdx}-${slotId}`);
  };

  const handleDragLeave = () => {
    updateDragOverCell(null);
  };

  // ─── Mutations: ย้ายและปรับขนาดคาบเรียน ───
  const moveTimetableMutation = useMutation({
    mutationFn: async ({ id, day_of_week, start_period }: { id: string | number; day_of_week: number; start_period: number }) => {
      return api.put(`/timetable/${id}/move`, { day_of_week, start_period });
    },
    onSuccess: () => {
      toast.success('ย้ายตารางสอนสำเร็จ');
      invalidateAllTimetableQueries();
    },
    onError: (err: ApiError) => {
      toast.error(err.response?.data?.message || 'ทำรายการไม่สำเร็จ');
    },
  });

  const resizeTimetableMutation = useMutation({
    mutationFn: async ({ id, end_period }: { id: string | number; end_period: number }) => {
      return api.put(`/timetable/${id}/resize`, { end_period });
    },
    onSuccess: () => {
      toast.success('ปรับขนาดคาบเรียนสำเร็จ');
      invalidateAllTimetableQueries();
    },
    onError: (err: ApiError) => {
      toast.error(err.response?.data?.message || 'ทำรายการไม่สำเร็จ');
    },
  });

  const handleDrop = (e: React.DragEvent, dayIdx: number, slotId: string | number) => {
    e.preventDefault();
    updateDragOverCell(null);
    if (!draggedEntry) return;

    const numericSlot = Number(slotId);
    if (slotId === 'lunch' || slotId === '' || !Number.isFinite(numericSlot)) {
      setDraggedEntry(null);
      setDragType(null);
      return;
    }

    if (dragType === 'resize') {
      if (dayIdx !== draggedEntry.day_of_week) {
        toast.error('ไม่สามารถยืดคาบเรียนข้ามวันได้');
        setDraggedEntry(null);
        setDragType(null);
        return;
      }
      if (numericSlot < draggedEntry.start_period) {
        toast.error('เวลาสิ้นสุดต้องไม่น้อยกว่าคาบเริ่มต้น');
        setDraggedEntry(null);
        setDragType(null);
        return;
      }
      resizeTimetableMutation.mutate({ id: draggedEntry.id, end_period: numericSlot });
    } else {
      moveTimetableMutation.mutate({ id: draggedEntry.id, day_of_week: dayIdx, start_period: numericSlot });
    }
    setDraggedEntry(null);
    setDragType(null);
  };

  const savingTimetable = timetableMutation.isPending || deleteTimetableMutation.isPending;
  const uploading = timetableUploadMutation.isPending;

  const renderTimetable = () => {
    const entriesByDay: Record<number, TimetableEntry[]> = {};
    for (let i = 0; i < 7; i++) entriesByDay[i] = [];

    const safeEntries = Array.isArray(timetableEntries) ? timetableEntries : [];
    safeEntries.forEach(entry => {
      if (entry && typeof entry.day_of_week === 'number' && entriesByDay[entry.day_of_week]) {
        entriesByDay[entry.day_of_week].push(entry);
      }
    });

    const getBgColor = (type?: string) => {
      if (type === 'lab') return 'bg-amber-100/80 border-amber-300 text-amber-800';
      if (type === 'activity') return 'bg-emerald-100/80 border-emerald-300 text-emerald-800';
      if (type === 'homeroom') return 'bg-rose-100/80 border-rose-300 text-rose-800';
      return 'bg-blue-100/80 border-blue-300 text-blue-800';
    };

    const slotIndex = (slotId: number | string) => TIME_SLOTS.findIndex(s => s.id === slotId);
    const gridCols = `90px repeat(${TIME_SLOTS.length}, minmax(0, 1fr))`;

    return (
      <div className="animate-fade-in-up">
        {loading ? (
          <div className="skeleton h-[500px] rounded-2xl w-full" />
        ) : timetableEntries.length === 0 ? (
          <div className="glass p-12 flex flex-col items-center justify-center text-center">
            <div className="w-16 h-16 bg-indigo-50 rounded-full flex items-center justify-center mb-4">
              <Table className="w-8 h-8 text-indigo-400" />
            </div>
            <h3 className="text-lg font-bold text-slate-700 mb-2">ยังไม่มีข้อมูลตารางเรียน</h3>
            <p className="text-slate-500 mb-6 max-w-md">อัพโหลดไฟล์ตารางเรียนในรูปแบบ รูปภาพ (JPG/PNG), CSV หรือ PDF เพื่อดึงข้อมูลอัตโนมัติ (รองรับ AI อ่านรูปภาพตารางสอน)</p>
            <button onClick={() => setShowUpload(true)} className="btn btn-primary">อัพโหลดไฟล์ตอนนี้</button>
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-[1fr_300px] gap-6">
            <div className="glass dark:bg-slate-900/85 dark:border-slate-800 p-1 overflow-x-auto rounded-2xl">
              <div className="w-full min-w-[950px]">
                {/* Header row */}
                <div className="grid" style={{ gridTemplateColumns: gridCols }}>
                  <div className="min-w-0 overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 p-2 text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center justify-center text-center">วัน / คาบ</div>
                  {TIME_SLOTS.map(slot => (
                    <div key={slot.id} className="min-w-0 overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 p-1 text-center">
                      <div className="text-[0.65rem] font-bold text-slate-700 dark:text-slate-200 truncate">{slot.label}</div>
                      <div className="text-[0.55rem] text-slate-500 dark:text-slate-400 font-normal mt-0.5 truncate">
                        {slot.start} - {slot.end}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Day rows */}
                {TIMETABLE_DAYS.map((dayName, dayIdx) => {
                  const dayEntries = (entriesByDay[dayIdx] || []).sort((a: TimetableEntry, b: TimetableEntry) => Number(a.start_period) - Number(b.start_period));
                  if (dayEntries.length === 0 && dayIdx > 4) return null;

                  return (
                    <div
                      key={dayIdx}
                      className="grid relative"
                      style={{ gridTemplateColumns: gridCols }}
                    >
                      <div
                        className="min-w-0 overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 p-2 text-sm font-bold text-slate-700 dark:text-slate-200 text-center flex items-center justify-center"
                        style={{ gridRow: 1, gridColumn: 1 }}
                      >
                        <span className="truncate">{dayName}</span>
                      </div>

                      {TIME_SLOTS.map((slot, sIdx) => {
                        const isDragOver = dragOverCell === `${dayIdx}-${slot.id}`;
                        const colPos = sIdx + 2;

                        if (slot.isBreak) {
                          return (
                            <div
                              key={`bg-${slot.id}`}
                              className="min-w-0 overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/60 p-0 text-center flex items-center justify-center min-h-[60px]"
                              style={{ gridRow: 1, gridColumn: colPos }}
                            >
                              <span className="text-[0.65rem] text-slate-400 dark:text-slate-500 font-medium opacity-50 whitespace-nowrap -rotate-90 origin-center select-none block">พักกลางวัน</span>
                            </div>
                          );
                        }

                        return (
                          <div
                            key={`bg-${slot.id}`}
                            className={`min-w-0 overflow-hidden border border-slate-200 dark:border-slate-800/80 min-h-[60px] transition-colors cursor-pointer hover:bg-indigo-50/30 dark:hover:bg-slate-800/40 ${isDragOver ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-600 ring-2 ring-indigo-200 dark:ring-indigo-500/50 ring-inset z-[5]' : ''}`}
                            style={{ gridRow: 1, gridColumn: colPos }}
                            onDragOver={(e) => handleDragOver(e, dayIdx, slot.id)}
                            onDragLeave={handleDragLeave}
                            onDrop={(e) => handleDrop(e, dayIdx, slot.id)}
                            onClick={() => openCreateTimetable(dayIdx, slot.id)}
                          />
                        );
                      })}

                      {dayEntries.map((entry: TimetableEntry) => {
                        const startIdx = slotIndex(entry.start_period);
                        const endIdx = slotIndex(entry.end_period);
                        if (startIdx === -1) return null;
                        const effectiveEndIdx = endIdx === -1 ? startIdx : endIdx;
                        const span = effectiveEndIdx - startIdx + 1;
                        const gridColStart = startIdx + 2;
                        const gridColEnd = effectiveEndIdx + 3;

                        const calcPeriodFromMouse = (e: React.MouseEvent<HTMLDivElement> | React.DragEvent<HTMLDivElement>) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const width = rect.width || e.currentTarget.clientWidth || 1;
                          const offsetX = Math.max(0, e.clientX - rect.left);
                          const colWidth = width / span;
                          const colIdx = Math.min(span - 1, Math.max(0, Math.floor(offsetX / colWidth)));
                          return TIME_SLOTS[startIdx + colIdx]?.id;
                        };

                        return (
                          <div
                            key={entry.id}
                            className={`min-w-0 overflow-hidden border rounded-md m-[2px] relative group transition-transform hover:scale-[1.03] z-10 hover:z-50 cursor-pointer ${entry.color ? '' : getBgColor(entry.entry_type)}`}
                            style={{
                              gridColumn: `${gridColStart} / ${gridColEnd}`,
                              gridRow: 1,
                              backgroundColor: entry.color ? `${entry.color}1c` : undefined,
                              borderColor: entry.color ? entry.color : undefined,
                            }}
                            onDragOver={(e) => {
                              if (!draggedEntry) return;
                              e.preventDefault();
                              e.dataTransfer.dropEffect = 'move';
                              const period = calcPeriodFromMouse(e);
                              if (period !== undefined) {
                                updateDragOverCell(`${dayIdx}-${period}`);
                              }
                            }}
                            onDragLeave={handleDragLeave}
                            onDrop={(e) => {
                              if (!draggedEntry) return;
                              const period = calcPeriodFromMouse(e);
                              if (period !== undefined) handleDrop(e, dayIdx, period);
                            }}
                            onMouseEnter={(e) => {
                              if (!showTimetableModal) {
                                const rect = e.currentTarget.getBoundingClientRect();
                                setHoverTooltip({ entry, rect });
                              }
                            }}
                            onMouseLeave={() => setHoverTooltip(null)}
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditTimetable(entry);
                              setHoverTooltip(null);
                            }}
                          >
                            <div
                              className="w-full h-full p-2 text-center cursor-grab active:cursor-grabbing flex flex-col justify-center min-h-[56px] select-none"
                              draggable={true}
                              onDragStart={(e) => handleDragStart(e, entry, 'move')}
                              onDragEnd={handleDragEnd}
                            >
                              <div
                                className="text-[0.7rem] font-bold truncate"
                                title={entry.subject_code || entry.subject_name || (entry.start_period === 0 ? '' : 'กิจกรรม')}
                                style={{ color: entry.color ? entry.color : undefined }}
                              >
                                {entry.subject_code || entry.subject_name || (entry.start_period === 0 ? '' : 'กิจกรรม')}
                              </div>
                              {entry.room && (
                                <div
                                  className="text-[0.6rem] opacity-80 truncate"
                                  style={{ color: entry.color ? entry.color : undefined }}
                                >
                                  ({entry.room}) {entry.group_name}
                                </div>
                              )}
                            </div>

                            <div
                              className="absolute right-0 top-0 bottom-0 w-3 cursor-ew-resize hover:bg-slate-900/20 flex flex-col justify-center items-center opacity-0 group-hover:opacity-100 transition-opacity z-30"
                              draggable={true}
                              onDragStart={(e) => {
                                e.stopPropagation();
                                handleDragStart(e, entry, 'resize');
                              }}
                              onDragEnd={handleDragEnd}
                              title="ลากเพื่อขยาย/ลดคาบ"
                            >
                              <div className="w-0.5 h-5 bg-slate-500 rounded-full"></div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="glass dark:bg-slate-900/85 dark:border-slate-800 p-5 flex flex-col h-full rounded-2xl">
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100 mb-4 pb-3 border-b border-slate-100 dark:border-slate-800">สรุปชั่วโมงสอน</h3>
              <div className="space-y-4 overflow-y-auto flex-1 pr-1">
                {(Array.isArray(timetableSummary) ? timetableSummary : []).map((sum, i) => (
                  <div key={i} className="flex gap-3 items-start p-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors">
                    <div className="w-2 h-2 rounded-full mt-1.5 bg-indigo-500 shrink-0"></div>
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between items-start">
                        <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">{sum.subject_code || sum.subject_name || 'กิจกรรม'}</p>
                        <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">{sum.total_hours} ชม.</span>
                      </div>
                      <p className="text-[0.65rem] text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">{sum.subject_name}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100 mb-1">ตารางสอนประจำสัปดาห์</h1>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={() => setShowUpload(true)} className="btn btn-primary flex items-center gap-2">
            <UploadCloud className="w-4 h-4" /> อัพโหลดไฟล์ตาราง (รูปภาพ/CSV/PDF)
          </button>
          {timetableEntries.length > 0 && (
            <button onClick={clearTimetable} className="btn btn-ghost text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 hover:border-red-200 dark:hover:border-red-900/60">
              ล้างข้อมูล
            </button>
          )}
        </div>
      </div>

      {renderTimetable()}

      {hoverTooltip && !draggedEntry && !showTimetableModal && createPortal(
        <div
          className="fixed z-[9999] w-48 bg-white dark:bg-slate-800 shadow-xl rounded-lg p-3 border border-slate-100 dark:border-slate-750 text-left pointer-events-none"
          style={{
            top: hoverTooltip.rect.top - 8,
            left: hoverTooltip.rect.left + hoverTooltip.rect.width / 2,
            transform: 'translate(-50%, -100%)',
          }}
        >
          <p className="text-xs font-bold text-slate-800 dark:text-slate-100">{hoverTooltip.entry.subject_name}</p>
          <p className="text-[0.65rem] text-slate-500 dark:text-slate-400 mt-1">{hoverTooltip.entry.subject_code}</p>
          <p className="text-[0.65rem] text-slate-500 dark:text-slate-400">ห้อง: {hoverTooltip.entry.room || '-'}</p>
          <p className="text-[0.65rem] text-slate-500 dark:text-slate-400">กลุ่ม: {hoverTooltip.entry.group_name || '-'}</p>
          <p className="text-[0.65rem] text-slate-500">คาบ: {hoverTooltip.entry.start_period} - {hoverTooltip.entry.end_period} ({hoverTooltip.entry.hours || (hoverTooltip.entry.end_period - hoverTooltip.entry.start_period + 1)} ชม.)</p>
          <p className="text-[0.6rem] text-indigo-500 mt-1">คลิกเพื่อแก้ไข/ลบคาบเรียน</p>
        </div>,
        document.body
      )}

      <TimetableUploadModal
        isOpen={showUpload}
        onClose={() => setShowUpload(false)}
        uploadFile={uploadFile}
        setUploadFile={setUploadFile}
        uploading={uploading}
        onSubmit={handleUploadSubmit}
      />

      <TimetableEntryModal
        isOpen={showTimetableModal}
        onClose={() => {
          setShowTimetableModal(false);
          setEditTimetableTarget(null);
        }}
        editTarget={editTimetableTarget}
        form={timetableForm}
        setForm={setTimetableForm}
        isFormHomeroom={isFormHomeroom}
        classroomsList={classroomsList}
        saving={savingTimetable}
        onPeriodChange={handlePeriodChange}
        onSubmit={handleTimetableSubmit}
        onDelete={handleDeleteTimetableEntry}
      />
    </div>
  );
}

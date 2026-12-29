'use client';

import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { CalendarHeart, X, Trash2, Save, Loader2, Info } from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';
import toast from '@/lib/toast';
import { AttendanceDayNote, Classroom, DayNoteScope, DayNoteType } from './types';

export interface AttendanceDayNoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  classroomId: string;
  selectedClassData?: Classroom;
  date: string;
  formattedDate: string;
  existingNote: AttendanceDayNote | null;
}

const DAY_NOTE_PRESETS = [
  'กีฬาสี',
  'วันไหว้ครู',
  'วันวิชาการ',
  'เข้าค่าย/อบรม',
  'ประชุม/กิจกรรมหน้าเสาธง',
  'งดสอนพิเศษ',
];

const TYPE_OPTIONS: Array<{
  value: DayNoteType;
  label: string;
  icon: string;
  activeClass: string;
}> = [
  {
    value: 'activity',
    label: 'วันกิจกรรม',
    icon: '🎯',
    activeClass:
      'bg-violet-600 text-white border-violet-600 shadow-md shadow-violet-500/20',
  },
  {
    value: 'no_class',
    label: 'งดการเรียนการสอน',
    icon: '📅',
    activeClass:
      'bg-sky-600 text-white border-sky-600 shadow-md shadow-sky-500/20',
  },
  {
    value: 'holiday',
    label: 'วันหยุดพิเศษสถานศึกษา',
    icon: '🏖️',
    activeClass:
      'bg-amber-600 text-white border-amber-600 shadow-md shadow-amber-500/20',
  },
];

export const AttendanceDayNoteModal = ({
  isOpen,
  onClose,
  classroomId,
  selectedClassData,
  date,
  formattedDate,
  existingNote,
}: AttendanceDayNoteModalProps) => {
  const queryClient = useQueryClient();
  const hasSemester = Boolean(selectedClassData?.semester_id);

  const [type, setType] = useState<DayNoteType>('activity');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [scope, setScope] = useState<DayNoteScope>('classroom');

  useEffect(() => {
    if (!isOpen) return;
    if (existingNote) {
      setType(existingNote.type);
      setTitle(existingNote.title);
      setNote(existingNote.note || '');
      setScope(existingNote.scope);
    } else {
      setType('activity');
      setTitle('');
      setNote('');
      setScope('classroom');
    }
  }, [isOpen, existingNote, date]);

  const invalidateRelated = () => {
    queryClient.invalidateQueries({ queryKey: ['attendance-day-notes', classroomId] });
    // Also refresh other classrooms if semester-wide note changed
    if (scope === 'semester' || existingNote?.scope === 'semester') {
      queryClient.invalidateQueries({ queryKey: ['attendance-day-notes'] });
    }
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post('/attendance/day-notes', {
        classroom_id: Number(classroomId),
        date,
        type,
        title: title.trim(),
        note: note.trim() || null,
        scope,
      });
      return res.data;
    },
    onSuccess: () => {
      invalidateRelated();
      toast.success('บันทึกหมายเหตุวันกิจกรรมเรียบร้อยแล้ว');
      onClose();
    },
    onError: (err: unknown) => {
      const message =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'ไม่สามารถบันทึกหมายเหตุได้';
      toast.error(message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      if (existingNote?.id) {
        return api.delete(`/attendance/day-notes?id=${existingNote.id}`);
      }
      return api.delete(
        `/attendance/day-notes?classroom_id=${classroomId}&date=${date}&scope=${scope}`
      );
    },
    onSuccess: () => {
      invalidateRelated();
      toast.success('ลบหมายเหตุวันกิจกรรมเรียบร้อยแล้ว');
      onClose();
    },
    onError: () => {
      toast.error('ไม่สามารถลบหมายเหตุได้');
    },
  });

  if (!isOpen || typeof window === 'undefined') return null;

  const isBusy = saveMutation.isPending || deleteMutation.isPending;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error('กรุณาระบุชื่อกิจกรรมหรือหมายเหตุ');
      return;
    }
    saveMutation.mutate();
  };

  return createPortal(
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl dark:shadow-black/60 w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto animate-scale-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-600 text-white flex items-center justify-center shadow-lg shadow-violet-500/25 shrink-0">
              <CalendarHeart className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100 leading-tight">
                {existingNote ? 'แก้ไขหมายเหตุวันกิจกรรม' : 'กำกับหมายเหตุวันกิจกรรม'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                วันที่: <span className="font-semibold text-violet-700 dark:text-violet-400">{formattedDate}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="w-5 h-5 text-slate-500 dark:text-slate-400" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Info Banner */}
          <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-violet-50/80 dark:bg-violet-950/40 border border-violet-200/80 dark:border-violet-800/70 text-xs text-violet-900 dark:text-violet-200">
            <Info className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0 mt-0.5" />
            <span>
              หมายเหตุนี้ใช้สำหรับ<strong>แสดงผลในตารางและไฟล์ส่งออกเท่านั้น</strong> ไม่มีผลต่อการนับสิทธิ์สอบ (ข.ร.) หรือคะแนนจิตพิสัย
            </span>
          </div>

          {/* Type Selector */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
              ประเภทหมายเหตุ
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {TYPE_OPTIONS.map((opt) => {
                const isActive = type === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setType(opt.value)}
                    className={`px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      isActive
                        ? opt.activeClass
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    <span>{opt.icon}</span>
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Title + Presets */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              ชื่อกิจกรรม / ข้อความกำกับในตาราง <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={120}
              placeholder="เช่น กีฬาสี, วันไหว้ครู, งานวิชาการ..."
              className="form-input w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:border-violet-500"
              required
            />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {DAY_NOTE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTitle(preset)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-violet-100 dark:hover:bg-violet-900/50 text-slate-600 dark:text-slate-300 hover:text-violet-700 dark:hover:text-violet-300 border border-slate-200/80 dark:border-slate-700 transition-colors cursor-pointer"
                >
                  + {preset}
                </button>
              ))}
            </div>
          </div>

          {/* Optional Note */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              รายละเอียดเพิ่มเติม (ไม่บังคับ)
            </label>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              maxLength={1000}
              placeholder="เช่น งดสอนคาบ 1-4 เพื่อร่วมพิธีเปิด หรือ หมายเหตุสำหรับผู้ตรวจรายงาน..."
              className="form-input w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:border-violet-500 resize-none"
            />
          </div>

          {/* Scope Selector */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
              ขอบเขตการแสดงผล
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setScope('classroom')}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  scope === 'classroom'
                    ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-400 dark:border-indigo-600 text-indigo-900 dark:text-indigo-200'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                }`}
              >
                <div className="text-xs font-bold">เฉพาะห้องเรียนนี้</div>
                <div className="text-[11px] opacity-80 mt-0.5 truncate">
                  {selectedClassData?.name || 'ห้องเรียนปัจจุบัน'}
                </div>
              </button>

              <button
                type="button"
                disabled={!hasSemester}
                onClick={() => hasSemester && setScope('semester')}
                className={`p-3 rounded-xl border text-left transition-all ${
                  !hasSemester
                    ? 'opacity-50 cursor-not-allowed bg-slate-100 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-400'
                    : scope === 'semester'
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-400 dark:border-indigo-600 text-indigo-900 dark:text-indigo-200 cursor-pointer'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 cursor-pointer'
                }`}
              >
                <div className="text-xs font-bold">ทุกห้องในภาคเรียนนี้</div>
                <div className="text-[11px] opacity-80 mt-0.5">
                  {hasSemester ? 'แสดงทุกห้องที่อยู่ในเทอมเดียวกัน' : 'ห้องนี้ยังไม่ได้ผูกภาคเรียน'}
                </div>
              </button>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            {existingNote ? (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => deleteMutation.mutate()}
                className="px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                {deleteMutation.isPending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>ลบหมายเหตุ</span>
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold transition-colors cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={isBusy}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white text-xs font-bold shadow-md shadow-violet-500/20 flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
              >
                {saveMutation.isPending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>บันทึกหมายเหตุ</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};

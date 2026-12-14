'use client';

import { createPortal } from 'react-dom';
import {
  Plus, Trash2, X, Loader2, GraduationCap, Upload, Camera, Sparkles,
} from 'lucide-react';
import UserAvatar, { ANIMAL_AVATARS, TEACHER_EMOJIS } from '@/components/UserAvatar';
import { Classroom, StudentFormState } from './types';

interface StudentFormModalProps {
  isOpen: boolean;
  editing: string | number | null;
  form: StudentFormState;
  setForm: React.Dispatch<React.SetStateAction<StudentFormState>>;
  showEmojiPicker: boolean;
  setShowEmojiPicker: (val: boolean) => void;
  isCompressingSingle: boolean;
  isSaving: boolean;
  singlePhotoInputRef: React.RefObject<HTMLInputElement | null>;
  gradeLevels: string[];
  branches: string[];
  classrooms: Classroom[];
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  onSinglePhotoChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export function StudentFormModal({
  isOpen,
  editing,
  form,
  setForm,
  showEmojiPicker,
  setShowEmojiPicker,
  isCompressingSingle,
  isSaving,
  singlePhotoInputRef,
  gradeLevels,
  branches,
  classrooms,
  onClose,
  onSubmit,
  onSinglePhotoChange,
}: StudentFormModalProps) {
  if (!isOpen) return null;

  return createPortal(
    <div className="modal-overlay" onClick={onClose}>
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-md p-7 animate-fade-in-up max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <GraduationCap className="w-5 h-5 text-white" />
            </div>
            <h2 className="text-lg font-bold text-slate-800">{editing ? 'แก้ไขข้อมูลนักเรียน' : 'เพิ่มนักเรียนใหม่'}</h2>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-indigo-50 rounded-xl"><X className="w-5 h-5 text-slate-500" /></button>
        </div>

        {/* Avatar Section */}
        <div className="flex flex-col items-center justify-center gap-2.5 pb-4 mb-4 border-b border-indigo-100/70">
          <div className="relative group">
            <UserAvatar
              avatar={form.avatar}
              name={form.name || 'นักเรียน'}
              userId={editing || 1}
              size="xl"
              className="rounded-3xl border-2 border-indigo-200 shadow-md transition-transform duration-200 group-hover:scale-105"
            />
            <button
              type="button"
              onClick={() => singlePhotoInputRef.current?.click()}
              disabled={isCompressingSingle}
              className="absolute -bottom-1 -right-1 bg-indigo-600 hover:bg-indigo-700 text-white p-2 rounded-xl shadow-md border-2 border-white transition-transform hover:scale-110"
              title="เลือกรูปภาพนักเรียน"
            >
              {isCompressingSingle ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
            </button>
          </div>

          <input
            ref={singlePhotoInputRef}
            type="file"
            accept="image/*"
            onChange={onSinglePhotoChange}
            className="hidden"
          />

          <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => singlePhotoInputRef.current?.click()}
              disabled={isCompressingSingle}
              className="px-2.5 py-1 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold border border-indigo-200 inline-flex items-center gap-1 transition-colors"
            >
              <Upload className="w-3 h-3" /> อัปโหลดรูปภาพ
            </button>
            <button
              type="button"
              onClick={() => setShowEmojiPicker(!showEmojiPicker)}
              className="px-2.5 py-1 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-700 font-semibold border border-purple-200 inline-flex items-center gap-1 transition-colors"
            >
              <Sparkles className="w-3 h-3" /> เลือกอิโมจิ
            </button>
            {form.avatar && (
              <button
                type="button"
                onClick={() => setForm(prev => ({ ...prev, avatar: '', remove_avatar: true }))}
                className="px-2 py-1 rounded-xl hover:bg-rose-50 text-slate-400 hover:text-rose-600 text-xs font-semibold transition-colors"
                title="ลบรูปและใช้อิโมจิตามลำดับ"
              >
                <Trash2 className="w-3 h-3" /> ลบรูป (ใช้อิโมจิเดิม)
              </button>
            )}
          </div>

          {showEmojiPicker && (
            <div className="w-full p-3 bg-slate-50 border border-indigo-100 rounded-2xl animate-fade-in-up space-y-2">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                <span>เลือกอิโมจิประจำตัว:</span>
                <button
                  type="button"
                  onClick={() => setShowEmojiPicker(false)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-8 gap-1.5 max-h-36 overflow-y-auto p-1 bg-white rounded-xl border border-slate-200">
                {[...ANIMAL_AVATARS, ...TEACHER_EMOJIS].map((emoji, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setForm(prev => ({ ...prev, avatar: emoji, remove_avatar: false }));
                      setShowEmojiPicker(false);
                    }}
                    className="w-7 h-7 flex items-center justify-center text-lg rounded-lg hover:bg-indigo-50 hover:scale-125 transition-transform"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="form-label" htmlFor="student-name">ชื่อ-นามสกุล</label>
            <input
              value={form.name}
              onChange={e => setForm({ ...form, name: e.target.value })}
              className="form-input"
              required
              id="student-name"
              placeholder="กรอกชื่อ-นามสกุล"
            />
          </div>
          <div>
            <label className="form-label" htmlFor="student-code">รหัสนักเรียน</label>
            <input
              value={form.student_code}
              onChange={e => setForm({ ...form, student_code: e.target.value })}
              className="form-input"
              id="student-code"
              placeholder="เช่น 65010001"
            />
          </div>
          <div>
            <label className="form-label" htmlFor="student-grade">ระดับชั้น / ห้อง (กลุ่มเรียน)</label>
            <input
              value={form.grade_level}
              onChange={e => setForm({ ...form, grade_level: e.target.value })}
              className="form-input"
              id="student-grade"
              placeholder="เช่น ปวช.1/1, ปวช.1/2 หรือ ม.3/1"
              list="grade-level-suggestions"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              หากเรียนรวมหลายห้องในวิชาเดียวกัน ให้ระบุทับห้อง เช่น ปวช.1/1, ปวช.1/2 เพื่อแยกห้องตอนเช็คชื่อ
            </p>
            {gradeLevels.length > 0 && (
              <datalist id="grade-level-suggestions">
                {gradeLevels.map(g => <option key={g} value={g} />)}
              </datalist>
            )}
          </div>
          <div>
            <label className="form-label" htmlFor="student-branch">สาขา</label>
            <input
              value={form.branch}
              onChange={e => setForm({ ...form, branch: e.target.value })}
              className="form-input"
              id="student-branch"
              placeholder="เช่น สาขาคอมพิวเตอร์, สาขาบัญชี"
              list="branch-suggestions"
            />
            {branches.length > 0 && (
              <datalist id="branch-suggestions">
                {branches.map(b => <option key={b} value={b} />)}
              </datalist>
            )}
          </div>
          <div>
            <label className="form-label" htmlFor="student-email">อีเมล</label>
            <input
              type="email"
              value={form.email}
              onChange={e => setForm({ ...form, email: e.target.value })}
              className="form-input"
              id="student-email"
              placeholder="student@email.com (ไม่บังคับ)"
            />
          </div>
          <div>
            <label className="form-label" htmlFor="student-classroom">ห้องเรียน</label>
            <select
              value={form.classroom_id}
              onChange={e => setForm({ ...form, classroom_id: e.target.value })}
              className="form-input"
              id="student-classroom"
            >
              <option value="">-- ไม่ระบุห้องเรียน --</option>
              {classrooms.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <button type="submit" disabled={isSaving || isCompressingSingle} className="btn btn-primary w-full py-3" id="student-save-btn">
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : editing ? 'อัปเดต' : <><Plus className="w-4 h-4" /> เพิ่มนักเรียน</>}
          </button>
        </form>
      </div>
    </div>,
    document.body
  );
}

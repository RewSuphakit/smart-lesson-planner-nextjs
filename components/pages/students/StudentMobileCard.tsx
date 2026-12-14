'use client';

import { CheckCircle, Edit, Trash2, GraduationCap, GitBranch } from 'lucide-react';
import UserAvatar from '@/components/UserAvatar';
import { Classroom, Student } from './types';

interface StudentMobileCardProps {
  student: Student;
  isSelected: boolean;
  classrooms: Classroom[];
  onToggleSelect: (id: string | number) => void;
  onEdit: (student: Student) => void;
  onDelete: (id: string | number) => void;
}

export function StudentMobileCard({
  student,
  isSelected,
  classrooms,
  onToggleSelect,
  onEdit,
  onDelete,
}: StudentMobileCardProps) {
  const roomName = student.classroom_id
    ? classrooms.find(c => String(c.id) === String(student.classroom_id))?.name || student.classroom_name
    : null;

  return (
    <div
      className={`bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden transition-colors duration-150 ${
        isSelected ? 'border-indigo-500/60 bg-indigo-50/40 dark:bg-indigo-950/20' : ''
      }`}
    >
      <div className="p-3.5 flex items-start gap-3">
        <label className="cursor-pointer group flex-shrink-0 pt-1">
          <input
            type="checkbox"
            className="sr-only peer"
            checked={isSelected}
            onChange={() => onToggleSelect(student.id)}
            aria-label={`เลือกนักเรียน ${student.name}`}
          />
          <div className={`w-5 h-5 rounded border flex items-center justify-center transition-all peer-focus:ring-2 peer-focus:ring-indigo-500 ${isSelected ? 'bg-indigo-500 border-indigo-500' : 'border-slate-600 group-hover:border-indigo-400 bg-indigo-50'}`}>
            {isSelected && <CheckCircle className="w-3.5 h-3.5 text-slate-800" />}
          </div>
        </label>

        <UserAvatar
          avatar={student.avatar}
          name={student.name}
          userId={student.id}
          size="md"
          className="rounded-2xl border border-indigo-100 shadow-sm shrink-0"
        />

        <div className="flex-1 min-w-0">
          <p className="font-semibold text-slate-800 text-sm truncate">{student.name}</p>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 mt-1">
            {student.student_code && <span>รหัส: {student.student_code}</span>}
            {student.grade_level && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-100 font-medium">
                <GraduationCap className="w-3 h-3" />ระดับ {student.grade_level}
              </span>
            )}
            {student.branch && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-violet-50 text-violet-700 border border-violet-100 font-medium">
                <GitBranch className="w-3 h-3" />{student.branch}
              </span>
            )}
            {roomName && <span>ห้อง: {roomName}</span>}
            {student.email && <span className="truncate max-w-full">{student.email}</span>}
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            onClick={() => onEdit(student)}
            className="p-2 rounded-xl hover:bg-indigo-500/10 text-slate-500 hover:text-indigo-700 transition-all"
            title="แก้ไข"
            aria-label={`แก้ไขข้อมูลของ ${student.name}`}
          >
            <Edit className="w-4 h-4" />
          </button>
          <button
            onClick={() => onDelete(student.id)}
            className="p-2 rounded-xl hover:bg-red-500/10 text-slate-500 hover:text-red-400 transition-all"
            title="ลบ"
            aria-label={`ลบข้อมูลของ ${student.name}`}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

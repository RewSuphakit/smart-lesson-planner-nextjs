'use client';

import {
  CheckCircle, Edit, Trash2, Users as UsersIcon, GraduationCap, GitBranch,
} from 'lucide-react';
import UserAvatar from '@/components/UserAvatar';
import { Classroom, Student } from './types';
import { StudentMobileCard } from './StudentMobileCard';

interface StudentTableProps {
  students: Student[];
  selectedStudents: Array<string | number>;
  classrooms: Classroom[];
  onSelectAll: () => void;
  onToggleSelect: (id: string | number) => void;
  onEdit: (student: Student) => void;
  onDelete: (id: string | number) => void;
}

export function StudentTable({
  students,
  selectedStudents,
  classrooms,
  onSelectAll,
  onToggleSelect,
  onEdit,
  onDelete,
}: StudentTableProps) {
  const allSelected = students.length > 0 && students.every(s => selectedStudents.includes(s.id));

  return (
    <>
      {students.length > 0 && (
        <div className="flex items-center px-2 py-1 gap-3">
          <label className="flex items-center gap-2 cursor-pointer group">
            <input
              type="checkbox"
              className="sr-only peer"
              checked={allSelected}
              onChange={onSelectAll}
              aria-label="เลือกทั้งหมดบนหน้าจอนี้"
            />
            <div className={`w-5 h-5 rounded border flex items-center justify-center transition-all peer-focus:ring-2 peer-focus:ring-indigo-500 ${allSelected ? 'bg-indigo-500 border-indigo-500' : 'border-slate-600 group-hover:border-indigo-400 bg-indigo-50'}`}>
              {allSelected && <CheckCircle className="w-3.5 h-3.5 text-slate-800" />}
            </div>
            <span className="text-sm text-slate-600 group-hover:text-slate-700">เลือกทั้งหมดบนหน้าจอนี้</span>
          </label>
        </div>
      )}

      {students.length === 0 ? (
        <div className="glass p-14 text-center">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-indigo-50 flex items-center justify-center mb-3">
            <UsersIcon className="w-7 h-7 text-slate-700" />
          </div>
          <p className="text-slate-500 text-sm font-medium">ยังไม่มีข้อมูลนักเรียน</p>
          <p className="text-slate-600 text-xs mt-1">เพิ่มนักเรียนเพื่อเริ่มบันทึกผลการเรียน</p>
        </div>
      ) : (
        <>
          {/* Mobile Card View */}
          <div className="space-y-3 md:hidden">
            {students.map((student) => (
              <StudentMobileCard
                key={student.id}
                student={student}
                isSelected={selectedStudents.includes(student.id)}
                classrooms={classrooms}
                onToggleSelect={onToggleSelect}
                onEdit={onEdit}
                onDelete={onDelete}
              />
            ))}
          </div>

          {/* Desktop List View */}
          <div className="hidden md:block space-y-3">
            {students.map((student) => (
              <div
                key={student.id}
                className={`bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs hover:border-indigo-300 dark:hover:border-slate-700 overflow-hidden transition-colors duration-150 ${selectedStudents.includes(student.id) ? 'border-indigo-500/60 bg-indigo-50/40 dark:bg-indigo-950/20' : ''}`}
              >
                <div className="p-4 flex items-center gap-4">
                  <label className="cursor-pointer group flex-shrink-0">
                    <input
                      type="checkbox"
                      className="sr-only peer"
                      checked={selectedStudents.includes(student.id)}
                      onChange={() => onToggleSelect(student.id)}
                      aria-label={`เลือกนักเรียน ${student.name}`}
                    />
                    <div className={`w-5 h-5 rounded border flex items-center justify-center transition-all peer-focus:ring-2 peer-focus:ring-indigo-500 ${selectedStudents.includes(student.id) ? 'bg-indigo-500 border-indigo-500' : 'border-slate-600 group-hover:border-indigo-400 bg-indigo-50'}`}>
                      {selectedStudents.includes(student.id) && <CheckCircle className="w-3.5 h-3.5 text-slate-800" />}
                    </div>
                  </label>
                  <UserAvatar
                    avatar={student.avatar}
                    name={student.name}
                    userId={student.id}
                    size="lg"
                    className="rounded-2xl border border-indigo-100 shadow-sm shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-slate-800 text-[0.95rem]">{student.name}</p>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-0.5">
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
                      {student.classroom_id && (() => {
                        const roomName = classrooms.find(c => String(c.id) === String(student.classroom_id))?.name || student.classroom_name;
                        return roomName ? <span>ห้อง: {roomName}</span> : null;
                      })()}
                      {student.email && <span>{student.email}</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => onEdit(student)}
                      className="p-2.5 rounded-xl hover:bg-indigo-500/10 text-slate-500 hover:text-indigo-700 transition-all"
                      title="แก้ไข"
                      aria-label={`แก้ไขข้อมูลของ ${student.name}`}
                    >
                      <Edit className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => onDelete(student.id)}
                      className="p-2.5 rounded-xl hover:bg-red-500/10 text-slate-500 hover:text-red-400 transition-all"
                      title="ลบ"
                      aria-label={`ลบข้อมูลของ ${student.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}

'use client';

import {
  Search, GitBranch, GraduationCap, X, Loader2, Trash2, CheckCircle,
} from 'lucide-react';
import { Classroom } from './types';

interface StudentFilterBarProps {
  search: string;
  setSearch: (val: string) => void;
  filterClassroomId: string;
  setFilterClassroomId: (val: string) => void;
  classrooms: Classroom[];
  branchGroups: Array<[string, number]>;
  gradeLevelGroups: Array<[string, number]>;
  filterBranch: string;
  setFilterBranch: (val: string) => void;
  filterGradeLevel: string;
  setFilterGradeLevel: (val: string) => void;
  selectedStudents: Array<string | number>;
  setSelectedStudents: (ids: Array<string | number>) => void;
  bulkAssignClassroomId: string;
  setBulkAssignClassroomId: (val: string) => void;
  bulkGradeLevel: string;
  setBulkGradeLevel: (val: string) => void;
  bulkBranch: string;
  setBulkBranch: (val: string) => void;
  gradeLevels: string[];
  branches: string[];
  isMutating: boolean;
  isBulkAssigning: boolean;
  isBulkMetaSaving: boolean;
  isBulkDeleting: boolean;
  onBulkAssign: () => void;
  onBulkMetaSave: () => void;
  onBulkDelete: () => void;
}

export function StudentFilterBar({
  search,
  setSearch,
  filterClassroomId,
  setFilterClassroomId,
  classrooms,
  branchGroups,
  gradeLevelGroups,
  filterBranch,
  setFilterBranch,
  filterGradeLevel,
  setFilterGradeLevel,
  selectedStudents,
  setSelectedStudents,
  bulkAssignClassroomId,
  setBulkAssignClassroomId,
  bulkGradeLevel,
  setBulkGradeLevel,
  bulkBranch,
  setBulkBranch,
  gradeLevels,
  branches,
  isMutating,
  isBulkAssigning,
  isBulkMetaSaving,
  isBulkDeleting,
  onBulkAssign,
  onBulkMetaSave,
  onBulkDelete,
}: StudentFilterBarProps) {
  return (
    <>
      {/* Filter and Search */}
      <div className="flex flex-col sm:flex-row gap-3 flex-wrap">
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="form-input pl-11"
            placeholder="ค้นหานักเรียน..."
            id="student-search"
            aria-label="ค้นหานักเรียน"
          />
        </div>
        <select
          value={filterClassroomId}
          onChange={e => setFilterClassroomId(e.target.value)}
          className="form-input w-full sm:w-64"
          id="filter-classroom"
          aria-label="กรองตามห้องเรียน"
        >
          <option value="">-- ทุกห้องเรียน --</option>
          {classrooms.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>

      {/* Branch Summary Cards */}
      {branchGroups.length > 1 && !filterBranch && (
        <div className="space-y-1.5 animate-fade-in-up">
          <div className="flex flex-wrap gap-2">
            {branchGroups.map(([branch, count]) => (
              <button
                key={branch}
                onClick={() => {
                  setFilterBranch(branch === 'ไม่ระบุสาขา' ? '__NONE__' : branch);
                  setFilterGradeLevel('');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all hover:scale-105 hover:shadow-sm bg-white/80 border-indigo-100 text-slate-700 hover:bg-indigo-50 hover:border-indigo-300"
              >
                <GitBranch className="w-3 h-3 text-indigo-500" />
                {branch}
                <span className="bg-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded-full text-[10px] font-bold ml-0.5">{count}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Branch & Grade Level Drill-Down Bar */}
      {filterBranch && (
        <div className="glass p-3.5 rounded-2xl border border-indigo-100 bg-gradient-to-r from-indigo-50/70 via-purple-50/50 to-white space-y-2.5 animate-fade-in-up">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs text-slate-500 font-medium">สาขาที่เลือก:</span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold bg-indigo-600 text-white shadow-sm shadow-indigo-600/20">
                <GitBranch className="w-3.5 h-3.5" />
                {filterBranch === '__NONE__' ? 'ไม่ระบุสาขา' : filterBranch}
              </span>
              <button
                onClick={() => {
                  setFilterBranch('');
                  setFilterGradeLevel('');
                }}
                className="text-xs text-slate-500 hover:text-red-500 underline transition-colors flex items-center gap-1"
                title="ยกเลิกการเลือกสาขา"
              >
                <X className="w-3 h-3" /> แสดงทุกสาขา
              </button>
            </div>

            {filterGradeLevel && (
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-slate-500 font-medium">ระดับที่เลือก:</span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold bg-emerald-600 text-white shadow-sm shadow-emerald-600/20">
                  <GraduationCap className="w-3.5 h-3.5" />
                  {filterGradeLevel === '__NONE__' ? 'ไม่ระบุระดับ' : filterGradeLevel}
                </span>
                <button
                  onClick={() => setFilterGradeLevel('')}
                  className="text-xs text-slate-500 hover:text-red-500 transition-colors p-0.5"
                  title="ล้างการเลือกระดับ"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {gradeLevelGroups.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-indigo-100/60">
              <span className="text-xs font-medium text-slate-600 mr-1 flex items-center gap-1">
                <GraduationCap className="w-3.5 h-3.5 text-emerald-600" /> ระดับในสาขานี้:
              </span>
              <button
                onClick={() => setFilterGradeLevel('')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${!filterGradeLevel
                  ? 'bg-purple-600 text-white shadow-sm shadow-purple-600/20 font-semibold'
                  : 'bg-white/80 text-slate-600 hover:bg-purple-50 border border-slate-200'
                  }`}
              >
                ทุกระดับ
              </button>
              {gradeLevelGroups.map(([grade, count]) => {
                const actualGrade = grade === 'ไม่ระบุระดับ' ? '__NONE__' : grade;
                const isSelected = filterGradeLevel === actualGrade;
                return (
                  <button
                    key={grade}
                    onClick={() => setFilterGradeLevel(isSelected ? '' : actualGrade)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${isSelected
                      ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/20 font-bold scale-105'
                      : 'bg-white/90 text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 border border-slate-200 hover:border-emerald-300'
                      }`}
                  >
                    <GraduationCap className={`w-3 h-3 ${isSelected ? 'text-white' : 'text-emerald-500'}`} />
                    {grade}
                    <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${isSelected ? 'bg-emerald-700 text-white' : 'bg-emerald-100/80 text-emerald-700'}`}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Standalone Grade Level chip */}
      {!filterBranch && filterGradeLevel && (
        <div className="flex items-center gap-2 animate-fade-in-up">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 text-white">
            <GraduationCap className="w-3.5 h-3.5" />
            ระดับ {filterGradeLevel === '__NONE__' ? 'ไม่ระบุระดับ' : filterGradeLevel}
          </span>
          <button
            onClick={() => setFilterGradeLevel('')}
            className="text-xs text-slate-500 hover:text-emerald-600 underline transition-colors"
          >
            แสดงทุกระดับ
          </button>
        </div>
      )}

      {/* Bulk Actions Bar */}
      {selectedStudents.length > 0 && (
        <div className="glass p-4 rounded-2xl space-y-3 border border-indigo-200 bg-indigo-500/5 animate-fade-in-up">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="bg-indigo-600 text-white px-3 py-1 rounded-full text-xs font-bold shadow-xs">
                เลือกแล้ว {selectedStudents.length} คน
              </span>
              <button
                onClick={() => setSelectedStudents([])}
                className="text-slate-600 hover:text-slate-800 text-xs font-medium underline"
              >
                ยกเลิกการเลือก
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <select
                value={bulkAssignClassroomId}
                onChange={e => setBulkAssignClassroomId(e.target.value)}
                className="form-input py-1.5 text-xs flex-1 sm:flex-none sm:w-52"
                id="bulk-assign-classroom"
                aria-label="เลือกห้องเรียนเป้าหมายสำหรับนักเรียนที่เลือก"
              >
                <option value="">-- ย้ายไปห้องเรียน/วิชา --</option>
                <option value="null">ไม่มีห้องเรียน (ลอยแพ)</option>
                {classrooms.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <button
                onClick={onBulkAssign}
                disabled={isMutating}
                className="btn btn-primary py-1.5 px-3 text-xs flex-1 sm:flex-none"
              >
                {isBulkAssigning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'ย้ายห้อง'}
              </button>
              <button
                onClick={onBulkDelete}
                disabled={isMutating}
                className="btn bg-red-500/10 hover:bg-red-500 text-red-500 hover:text-white border border-red-500/20 py-1.5 px-3 text-xs flex-1 sm:flex-none flex items-center justify-center gap-1.5"
              >
                {isBulkDeleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                <span>ลบที่เลือก</span>
              </button>
            </div>
          </div>

          <div className="pt-2.5 border-t border-indigo-200/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <span className="text-xs font-semibold text-indigo-900 flex items-center gap-1.5 shrink-0">
              <GraduationCap className="w-4 h-4 text-emerald-600" />
              <span>กำหนดห้องย่อย / สาขา (ใช้แยกห้องตอนเช็คชื่อ):</span>
            </span>
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <input
                type="text"
                value={bulkGradeLevel}
                onChange={e => setBulkGradeLevel(e.target.value)}
                placeholder="ระดับชั้น/ห้อง เช่น ปวช.1/1"
                list="bulk-grade-suggestions"
                className="form-input py-1.5 text-xs flex-1 sm:w-44 bg-white"
                aria-label="กำหนดระดับชั้นหรือห้องย่อยแบบกลุ่ม"
              />
              {gradeLevels.length > 0 && (
                <datalist id="bulk-grade-suggestions">
                  {gradeLevels.map(g => <option key={g} value={g} />)}
                </datalist>
              )}
              <input
                type="text"
                value={bulkBranch}
                onChange={e => setBulkBranch(e.target.value)}
                placeholder="สาขา เช่น คอมพิวเตอร์"
                list="bulk-branch-suggestions"
                className="form-input py-1.5 text-xs flex-1 sm:w-44 bg-white"
                aria-label="กำหนดสาขาวิชาแบบกลุ่ม"
              />
              {branches.length > 0 && (
                <datalist id="bulk-branch-suggestions">
                  {branches.map(b => <option key={b} value={b} />)}
                </datalist>
              )}
              <button
                type="button"
                onClick={onBulkMetaSave}
                disabled={isMutating}
                className="btn bg-emerald-600 hover:bg-emerald-700 text-white py-1.5 px-3.5 text-xs font-bold shadow-xs flex items-center justify-center gap-1.5 w-full sm:w-auto"
              >
                {isBulkMetaSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle className="w-3.5 h-3.5" />}
                <span>บันทึกห้องย่อย/สาขา</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

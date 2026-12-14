'use client';

import {
  Loader2, Save, CheckCircle, XCircle, AlertCircle, X, Search, Check,
  RefreshCw, ChevronDown,
} from 'lucide-react';
import {
  AutoSaveStatus,
  DailyStats,
  SectionDailyStats,
  Student,
  StudentSectionGroup,
  StudentStats,
} from './types';
import { MobileStudentAttendanceCard } from './MobileStudentAttendanceCard';
import { MemoizedDesktopStudentRow } from './DesktopStudentRow';

interface AttendanceDailyListProps {
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  filteredStudents: Student[];
  hasMultipleSections: boolean;
  selectedSectionKey: string;
  setSelectedSectionKey: (key: string) => void;
  visibleSectionGroups: StudentSectionGroup<Student>[];
  collapsedSections: Record<string, boolean>;
  toggleSectionCollapse: (key: string) => void;
  sectionDailyStatsMap: Record<string, SectionDailyStats>;
  activeSectionGroup: StudentSectionGroup<Student> | null;
  attendance: Record<string, string>;
  checkedAtMap: Record<string, string>;
  getStudentStats: (studentId: string) => StudentStats;
  maxAllowedAbsences: number;
  lateToAbsentRatio: number;
  leaveToAbsentRatio: number;
  onStatusChange: (studentId: string, status: string) => void;
  onViewHistory: (student: Student) => void;
  onMarkStudents: (targetStudents: Student[], status: string, scopeLabel?: string) => void;
  onMarkAll: (status: string) => void;
  onResetDraft: () => void;
  autoSave: boolean;
  setAutoSave: (val: boolean) => void;
  autoSaveStatus: AutoSaveStatus;
  setAutoSaveStatus: (status: AutoSaveStatus) => void;
  saving: boolean;
  onSave: () => void;
  dailyStats: DailyStats;
}

export function AttendanceDailyList({
  searchQuery,
  setSearchQuery,
  filteredStudents,
  hasMultipleSections,
  selectedSectionKey,
  setSelectedSectionKey,
  visibleSectionGroups,
  collapsedSections,
  toggleSectionCollapse,
  sectionDailyStatsMap,
  activeSectionGroup,
  attendance,
  checkedAtMap,
  getStudentStats,
  maxAllowedAbsences,
  lateToAbsentRatio,
  leaveToAbsentRatio,
  onStatusChange,
  onViewHistory,
  onMarkStudents,
  onMarkAll,
  onResetDraft,
  autoSave,
  setAutoSave,
  autoSaveStatus,
  setAutoSaveStatus,
  saving,
  onSave,
  dailyStats,
}: AttendanceDailyListProps) {
  const renderAutoSaveStatus = () => {
    switch (autoSaveStatus) {
      case 'saving':
        return (
          <div className="flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400 font-semibold animate-pulse">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>กำลังบันทึกอัตโนมัติ...</span>
          </div>
        );
      case 'saved':
        return (
          <div className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-semibold animate-all">
            <Check className="w-3.5 h-3.5" />
            <span>บันทึกสำเร็จ</span>
          </div>
        );
      case 'error':
        return (
          <div className="flex items-center gap-1.5 text-xs text-red-500 dark:text-red-400 font-semibold">
            <AlertCircle className="w-3.5 h-3.5" />
            <span>บันทึกไม่สำเร็จ</span>
          </div>
        );
      default:
        return (
          <div className="flex items-center gap-2 text-xs text-slate-400 dark:text-slate-400 font-medium">
            <span className="relative flex h-2 w-2 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span>บันทึกอัตโนมัติพร้อมใช้งาน</span>
          </div>
        );
    }
  };

  return (
    <div className="glass dark:bg-slate-900/85 overflow-hidden rounded-3xl border border-indigo-100/80 dark:border-slate-800 shadow-xl shadow-indigo-100/20 dark:shadow-black/40 pb-16 md:pb-0 bg-white/95 dark:bg-slate-900">
      {/* Search and Bulk Operations Bar */}
      <div className="p-4 sm:p-5 border-b border-indigo-50/80 dark:border-slate-800 bg-white/50 dark:bg-slate-900/60 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3.5">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="ค้นหาชื่อหรือรหัสประจำตัว..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="form-input pl-10 pr-8 py-2 text-xs bg-white dark:bg-slate-800 dark:text-slate-100 border-slate-200/90 dark:border-slate-700 rounded-xl focus:border-indigo-500 shadow-2xs w-full"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto justify-between sm:justify-end">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-bold mr-1">
            กำหนดเร็ว{activeSectionGroup ? ` (${activeSectionGroup.label})` : ''}:
          </span>
          <button
            type="button"
            onClick={() => onMarkAll('present')}
            className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-400 text-xs font-bold border border-emerald-200/70 dark:border-emerald-800 transition-all shadow-2xs cursor-pointer flex items-center gap-1"
          >
            <CheckCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>มาทุกคน{activeSectionGroup ? ` (${activeSectionGroup.label})` : ''}</span>
          </button>
          <button
            type="button"
            onClick={() => onMarkAll('absent')}
            className="px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-400 text-xs font-bold border border-rose-200/70 dark:border-rose-900/60 transition-all shadow-2xs cursor-pointer flex items-center gap-1"
          >
            <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
            <span>ขาดทุกคน{activeSectionGroup ? ` (${activeSectionGroup.label})` : ''}</span>
          </button>
          <button
            type="button"
            onClick={onResetDraft}
            className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold border border-slate-200 dark:border-slate-700 transition-all shadow-2xs cursor-pointer flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
            <span>คืนค่า</span>
          </button>
        </div>
      </div>

      {/* Mobile Card List View */}
      <div className="block md:hidden p-3 space-y-3">
        {filteredStudents.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 font-semibold">
            ไม่พบรายชื่อนักเรียนที่ตรงกับคำค้นหา
          </div>
        ) : hasMultipleSections && selectedSectionKey === 'all' ? (
          visibleSectionGroups.map(grp => {
            const isCollapsed = Boolean(collapsedSections[grp.key]);
            const secStats = sectionDailyStatsMap[grp.key];
            return (
              <div key={grp.key} className="space-y-2.5">
                <div className="p-3 rounded-2xl bg-gradient-to-r from-indigo-50/95 via-violet-50/70 to-white dark:from-slate-800/95 dark:via-slate-800/70 dark:to-slate-800 border border-indigo-100/90 dark:border-slate-700 shadow-2xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => toggleSectionCollapse(grp.key)}
                      className="flex items-center gap-2 min-w-0 text-left"
                      title={isCollapsed ? 'คลิกเพื่อกางรายชื่อห้องนี้' : 'คลิกเพื่อพับเก็บรายชื่อห้องนี้'}
                    >
                      <ChevronDown className={`w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 transition-transform ${isCollapsed ? '-rotate-90' : ''}`} />
                      <span className="font-extrabold text-sm text-indigo-950 dark:text-indigo-200 truncate">{grp.fullLabel}</span>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white dark:bg-slate-700 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-slate-600 shrink-0">
                        {grp.students.length} คน
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSelectedSectionKey(grp.key)}
                      className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 px-2 py-1 rounded-lg bg-white/90 dark:bg-slate-700/90 border border-indigo-200/70 dark:border-slate-600 shrink-0"
                    >
                      แยกห้องนี้ →
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                    {secStats && (
                      <div className="flex items-center gap-1.5 text-[11px] font-bold flex-wrap">
                        <span className="text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded border border-emerald-200/70 dark:border-emerald-800/70">มา {secStats.present}</span>
                        <span className="text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 rounded border border-amber-200/70 dark:border-amber-800/70">สาย {secStats.late}</span>
                        <span className="text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 px-1.5 py-0.5 rounded border border-rose-200/70 dark:border-rose-800/70">ขาด {secStats.absent}</span>
                        <span className="text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 px-1.5 py-0.5 rounded border border-blue-200/70 dark:border-blue-800/70">ลา {secStats.leave}</span>
                      </div>
                    )}
                    <div className="flex items-center gap-1.5 ml-auto">
                      <button
                        type="button"
                        onClick={() => onMarkStudents(grp.students, 'present', grp.label)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-[11px] font-bold shadow-2xs"
                      >
                        ✓ มาทั้งห้อง
                      </button>
                      <button
                        type="button"
                        onClick={() => onMarkStudents(grp.students, 'absent', grp.label)}
                        className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/50 text-[11px] font-bold"
                      >
                        ขาดทั้งห้อง
                      </button>
                    </div>
                  </div>
                </div>

                {!isCollapsed && (
                  <div className="space-y-2.5 pl-1">
                    {grp.students.map(student => (
                      <MobileStudentAttendanceCard
                        key={student.id}
                        student={student}
                        status={attendance[student.id]}
                        checkedAt={checkedAtMap[student.id]}
                        stats={getStudentStats(student.id)}
                        maxAllowedAbsences={maxAllowedAbsences}
                        lateToAbsentRatio={lateToAbsentRatio}
                        leaveToAbsentRatio={leaveToAbsentRatio}
                        sectionBadge={grp.label}
                        onStatusSelect={onStatusChange}
                        onViewHistory={onViewHistory}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })
        ) : (
          <div className="space-y-2.5">
            {filteredStudents.map((student) => (
              <MobileStudentAttendanceCard
                key={student.id}
                student={student}
                status={attendance[student.id]}
                checkedAt={checkedAtMap[student.id]}
                stats={getStudentStats(student.id)}
                maxAllowedAbsences={maxAllowedAbsences}
                lateToAbsentRatio={lateToAbsentRatio}
                leaveToAbsentRatio={leaveToAbsentRatio}
                sectionBadge={hasMultipleSections ? (student.grade_level || null) : null}
                onStatusSelect={onStatusChange}
                onViewHistory={onViewHistory}
              />
            ))}
          </div>
        )}
      </div>

      {/* Desktop Modern Horizontal Card Rows */}
      <div className="hidden md:block p-4 sm:p-5">
        <div className="max-w-5xl xl:max-w-6xl mx-auto space-y-2.5">
          <div className="px-4 py-2 flex items-center justify-between text-xs font-bold text-slate-400 dark:text-slate-500">
            <div className="w-80 lg:w-96 flex items-center gap-3">
              <span className="w-6 text-right">#</span>
              <span>ข้อมูลนักเรียน & ความเสี่ยง</span>
            </div>
            <div className="text-center font-bold">สถานะการมาเรียน</div>
            <div className="w-56 lg:w-64 text-right">โควตาขาด & สถิติสะสม</div>
          </div>

          {filteredStudents.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500 dark:text-slate-400 font-semibold bg-slate-50/50 dark:bg-slate-800/40 rounded-2xl border border-slate-200/80 dark:border-slate-800">
              ไม่พบรายชื่อนักเรียนที่ตรงกับคำค้นหา
            </div>
          ) : hasMultipleSections && selectedSectionKey === 'all' ? (
            visibleSectionGroups.map(grp => {
              const isCollapsed = Boolean(collapsedSections[grp.key]);
              const secStats = sectionDailyStatsMap[grp.key];
              const isAllMarked = secStats && secStats.total > 0 && secStats.marked === secStats.total;
              return (
                <div key={grp.key} className="space-y-2.5">
                  <div className="p-3.5 rounded-2xl bg-gradient-to-r from-indigo-50/90 via-violet-50/50 to-indigo-50/30 dark:from-slate-800/90 dark:via-slate-800/60 dark:to-slate-800/40 border border-indigo-100 dark:border-slate-750 flex items-center justify-between gap-3 shadow-2xs">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => toggleSectionCollapse(grp.key)}
                        className="flex items-center gap-2 text-left group cursor-pointer"
                        title={isCollapsed ? 'คลิกเพื่อกางรายชื่อห้องนี้' : 'คลิกเพื่อพับเก็บรายชื่อห้องนี้'}
                      >
                        <div className="w-6 h-6 rounded-lg bg-white dark:bg-slate-750 border border-indigo-200/80 dark:border-slate-700 flex items-center justify-center text-indigo-600 dark:text-indigo-400 group-hover:bg-indigo-600 group-hover:text-white transition-colors shadow-2xs">
                          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isCollapsed ? '-rotate-90' : ''}`} />
                        </div>
                        <span className="font-extrabold text-sm text-indigo-950 dark:text-indigo-200">{grp.fullLabel}</span>
                      </button>

                      <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-slate-750 shadow-2xs">
                        {grp.students.length} คน
                      </span>

                      {secStats && (
                        <div className="flex items-center gap-1.5 text-[11px] font-bold ml-1 flex-wrap">
                          <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800">มา {secStats.present}</span>
                          <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800">สาย {secStats.late}</span>
                          <span className="px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200/70 dark:border-rose-800">ขาด {secStats.absent}</span>
                          <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200/70 dark:border-blue-800">ลา {secStats.leave}</span>
                          <span className={`px-2 py-0.5 rounded-md border ${isAllMarked
                            ? 'bg-emerald-500 text-white border-emerald-600'
                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                            }`}>
                            เช็คแล้ว {secStats.marked}/{secStats.total}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onMarkStudents(grp.students, 'present', grp.label)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800 text-xs font-bold transition-colors cursor-pointer"
                        title={`เช็คชื่อมาเรียนทั้งห้อง ${grp.fullLabel}`}
                      >
                        ✓ มาทั้งห้อง {grp.label}
                      </button>
                      <button
                        type="button"
                        onClick={() => onMarkStudents(grp.students, 'absent', grp.label)}
                        className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-slate-700 text-rose-600 dark:text-rose-400 border border-rose-200/80 dark:border-slate-700 text-xs font-bold transition-colors cursor-pointer"
                        title={`เช็คชื่อขาดทั้งห้อง ${grp.fullLabel}`}
                      >
                        ขาดทั้งห้อง
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedSectionKey(grp.key)}
                        className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors shadow-2xs cursor-pointer"
                        title={`สลับไปแสดงเฉพาะห้อง ${grp.label}`}
                      >
                        แยกห้องนี้ →
                      </button>
                    </div>
                  </div>
                  {!isCollapsed && (
                    <div className="space-y-2.5">
                      {grp.students.map((student, idx) => (
                        <MemoizedDesktopStudentRow
                          key={student.id}
                          student={student}
                          idx={idx}
                          showRoomPill={Boolean(searchQuery.trim())}
                          status={attendance[student.id]}
                          checkedAt={checkedAtMap[student.id]}
                          stats={getStudentStats(student.id)}
                          maxAllowedAbsences={maxAllowedAbsences}
                          lateToAbsentRatio={lateToAbsentRatio}
                          leaveToAbsentRatio={leaveToAbsentRatio}
                          onStatusSelect={onStatusChange}
                          onViewHistory={onViewHistory}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            filteredStudents.map((student, idx) => (
              <MemoizedDesktopStudentRow
                key={student.id}
                student={student}
                idx={idx}
                showRoomPill={false}
                status={attendance[student.id]}
                checkedAt={checkedAtMap[student.id]}
                stats={getStudentStats(student.id)}
                maxAllowedAbsences={maxAllowedAbsences}
                lateToAbsentRatio={lateToAbsentRatio}
                leaveToAbsentRatio={leaveToAbsentRatio}
                onStatusSelect={onStatusChange}
                onViewHistory={onViewHistory}
              />
            ))
          )}
        </div>
      </div>

      {/* Sticky Save Bar */}
      <div className="p-4 sm:p-5 border-t border-indigo-100/70 dark:border-slate-800 bg-gradient-to-r from-slate-50/90 via-white to-indigo-50/40 dark:from-slate-900/95 dark:via-slate-900 dark:to-slate-900/90 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <label className="relative inline-flex items-center cursor-pointer select-none shrink-0">
            <input
              type="checkbox"
              checked={autoSave}
              onChange={(e) => {
                setAutoSave(e.target.checked);
                if (e.target.checked) {
                  setAutoSaveStatus('idle');
                }
              }}
              className="sr-only peer"
            />
            <div className="w-10 h-5.5 bg-slate-200 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 dark:after:border-slate-600 after:border after:rounded-full after:h-4.5 after:w-4.5 after:transition-all peer-checked:bg-indigo-600 shrink-0"></div>
            <span className="ml-2.5 text-xs sm:text-sm font-extrabold text-slate-700 dark:text-slate-200">บันทึกอัตโนมัติ</span>
          </label>

          {autoSave && renderAutoSaveStatus()}
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
          {!autoSave ? (
            <>
              <button
                type="button"
                onClick={onResetDraft}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold hover:bg-slate-50 dark:hover:bg-slate-700 transition-all text-xs cursor-pointer shadow-2xs"
              >
                ยกเลิกการแก้ไข
              </button>
              <button
                type="button"
                onClick={onSave}
                disabled={saving}
                className="btn btn-primary px-6 py-2.5 shadow-md shadow-indigo-500/20 flex items-center justify-center gap-2 text-xs font-bold rounded-xl cursor-pointer"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>บันทึกประวัติการเช็คชื่อ</span>
              </button>
            </>
          ) : (
            <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold bg-white/80 dark:bg-slate-800/80 px-3 py-1.5 rounded-xl border border-slate-200/60 dark:border-slate-700 shadow-2xs">
              ⚡ บันทึกข้อมูลอัตโนมัติเมื่อกดเลือกสถานะ
            </span>
          )}
        </div>
      </div>

      {/* Mobile Sticky Quick Summary & Action Bar */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-indigo-100 dark:border-slate-800 px-4 py-2.5 shadow-lg flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
          <div className="text-xs">
            <span className="font-extrabold text-slate-800 dark:text-slate-100">{dailyStats.marked}/{dailyStats.total}</span>
            <span className="text-slate-500 dark:text-slate-400 ml-1">เช็คแล้ว</span>
          </div>
          {autoSave && (
            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold bg-emerald-50 dark:bg-emerald-950/60 px-1.5 py-0.5 rounded border border-emerald-100 dark:border-emerald-800">
              {autoSaveStatus === 'saving' ? 'บันทึก...' : 'บันทึกอัตโนมัติ'}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {!autoSave && (
            <button
              type="button"
              onClick={onSave}
              disabled={saving || dailyStats.marked === 0}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-xs font-bold shadow-md shadow-indigo-500/20 active:scale-95 flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>บันทึก</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 text-xs font-bold"
            title="เลื่อนขึ้นบนสุด"
          >
            ↑
          </button>
        </div>
      </div>
    </div>
  );
}

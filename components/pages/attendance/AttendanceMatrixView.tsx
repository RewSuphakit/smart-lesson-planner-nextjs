'use client';

import { Fragment } from 'react';
import { Calendar as CalendarIcon, Search, Grid, Loader2, Sparkles, ChevronDown } from 'lucide-react';
import toast from '@/lib/toast';
import UserAvatar from '@/components/UserAvatar';
import { checkThaiHoliday, HolidayInfo } from '@/lib/thaiHolidays';
import { ThaiDateRangePicker } from './ThaiDateRangePicker';
import { MemoizedAttendanceCell } from './MemoizedAttendanceCell';
import { ActiveTab, AttendanceDayNote, Student, StudentSectionGroup } from './types';

interface AttendanceMatrixViewProps {
  matrixStartDate: string;
  matrixEndDate: string;
  setMatrixStartDate: (val: string) => void;
  setMatrixEndDate: (val: string) => void;
  matrixDates: string[];
  teachingDays: number[];
  setTeachingDays: (days: number[] | ((prev: number[]) => number[])) => void;
  teachingDayGovHolidays: HolidayInfo[];
  rangeDayNotes: AttendanceDayNote[];
  holidayMap: Record<string, HolidayInfo>;
  searchQuery: string;
  setSearchQuery: (val: string) => void;
  matrixLoading: boolean;
  filteredStudents: Student[];
  hasMultipleSections: boolean;
  selectedSectionKey: string;
  setSelectedSectionKey: (key: string) => void;
  visibleSectionGroups: StudentSectionGroup<Student>[];
  collapsedSections: Record<string, boolean>;
  toggleSectionCollapse: (key: string) => void;
  matrixRecordMap: Map<string, string>;
  matrixTimeMap: Map<string, string>;
  matrixEditingCell: { studentId: string; date: string } | null;
  setMatrixEditingCell: (cell: { studentId: string; date: string } | null) => void;
  cellPopoverRef: React.RefObject<HTMLDivElement | null>;
  onMatrixCellUpdate: (studentId: string, dateStr: string, status: string) => void;
  onMatrixCellDelete: (studentId: string, dateStr: string) => void;
  setDate: (dateStr: string) => void;
  setActiveTab: (tab: ActiveTab) => void;
}

export function AttendanceMatrixView({
  matrixStartDate,
  matrixEndDate,
  setMatrixStartDate,
  setMatrixEndDate,
  matrixDates,
  teachingDays,
  setTeachingDays,
  teachingDayGovHolidays,
  rangeDayNotes,
  holidayMap,
  searchQuery,
  setSearchQuery,
  matrixLoading,
  filteredStudents,
  hasMultipleSections,
  selectedSectionKey,
  setSelectedSectionKey,
  visibleSectionGroups,
  collapsedSections,
  toggleSectionCollapse,
  matrixRecordMap,
  matrixTimeMap,
  matrixEditingCell,
  setMatrixEditingCell,
  cellPopoverRef,
  onMatrixCellUpdate,
  onMatrixCellDelete,
  setDate,
  setActiveTab,
}: AttendanceMatrixViewProps) {
  const renderMatrixStudentRow = (student: Student, idx: number, showRoomSubtitle = false) => (
    <tr
      key={student.id}
      className={`border-b border-indigo-50/50 dark:border-slate-800/80 hover:bg-indigo-50/20 dark:hover:bg-slate-800/40 transition-colors ${
        idx % 2 === 0 ? 'bg-slate-50/40 dark:bg-slate-800/25' : 'bg-transparent'
      }`}
    >
      <td className="p-4 font-semibold text-slate-800 dark:text-slate-100 text-sm sticky left-0 bg-white dark:bg-slate-900 z-20 shadow-[4px_0_8px_-2px_rgba(0,0,0,0.06)] dark:shadow-[4px_0_8px_-2px_rgba(0,0,0,0.4)] border-r border-indigo-100 dark:border-slate-800 flex items-center gap-2 h-14 overflow-hidden text-ellipsis whitespace-nowrap">
        <UserAvatar avatar={student.avatar} name={student.name} userId={student.id} size="sm" />
        <div className="min-w-0">
          <p className="font-semibold text-slate-800 dark:text-slate-100 text-xs truncate leading-snug">{student.name}</p>
          {(student.student_code || (showRoomSubtitle && student.grade_level)) && (
            <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-none mt-0.5 truncate">
              {student.student_code || '-'}
              {showRoomSubtitle && student.grade_level ? ` · ${student.grade_level}` : ''}
            </p>
          )}
        </div>
      </td>

      {matrixDates.map(dateStr => {
        const status = matrixRecordMap.get(`${student.id}_${dateStr}`) ?? null;
        const checkedAt = matrixTimeMap.get(`${student.id}_${dateStr}`) ?? null;
        const isEditing = matrixEditingCell?.studentId === student.id && matrixEditingCell?.date === dateStr;
        const holiday = holidayMap[dateStr] || checkThaiHoliday(dateStr);

        return (
          <MemoizedAttendanceCell
            key={dateStr}
            status={status}
            checkedAt={checkedAt}
            isEditing={isEditing}
            onEditClick={() => setMatrixEditingCell({ studentId: student.id, date: dateStr })}
            onStatusSelect={(statusVal: string) => onMatrixCellUpdate(student.id, dateStr, statusVal)}
            onDeleteClick={status ? () => onMatrixCellDelete(student.id, dateStr) : undefined}
            popoverRef={isEditing ? cellPopoverRef : undefined}
            holiday={holiday}
          />
        );
      })}
    </tr>
  );

  return (
    <div className="space-y-6">
      {/* Modern Thai Date range filter card */}
      <div className="bg-gradient-to-r from-indigo-500/10 via-purple-500/5 to-blue-500/10 dark:from-slate-850 dark:via-slate-850 dark:to-slate-850 p-4 sm:p-5 rounded-3xl border border-indigo-100/80 dark:border-slate-800 shadow-lg shadow-indigo-500/5 dark:shadow-black/40 backdrop-blur-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-500 text-white flex items-center justify-center shadow-md shadow-indigo-500/20 shrink-0">
              <CalendarIcon className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-slate-800 dark:text-slate-100 text-base">ตัวเลือกช่วงวันที่แสดงผล</h3>
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-100/80 dark:bg-indigo-950/60 px-2.5 py-0.5 rounded-full border border-indigo-200/60 dark:border-indigo-800">
                  <Sparkles className="w-3 h-3 text-indigo-500 dark:text-indigo-400 animate-pulse" /> ปฏิทินไทย
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">คลิกเพื่อเลือกวันเริ่มต้น-สิ้นสุดบนปฏิทินไทย หรือใช้ปุ่มลัดเลือกช่วงเวลา</p>
            </div>
          </div>

          <div className="flex items-center gap-3 flex-wrap sm:flex-nowrap justify-between sm:justify-end">
            <ThaiDateRangePicker
              startDate={matrixStartDate}
              endDate={matrixEndDate}
              onChange={(start: string, end: string) => {
                setMatrixStartDate(start);
                setMatrixEndDate(end);
              }}
            />

            <div className="flex items-center gap-2">
              <div className="text-xs text-slate-600 dark:text-slate-300 font-bold bg-white/80 dark:bg-slate-800/80 px-3 py-2 rounded-2xl border border-indigo-100/80 dark:border-slate-700 shadow-sm flex items-center gap-2 shrink-0">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span>
                <span>{matrixDates.length > 0 ? `${matrixDates.length} คาบเรียน/วันในตาราง` : '0 คาบ'}</span>
              </div>
              {teachingDayGovHolidays.length > 0 && (
                <div
                  className="text-xs text-amber-900 dark:text-amber-300 font-bold bg-amber-50 dark:bg-amber-950/60 px-3 py-2 rounded-2xl border border-amber-200/80 dark:border-amber-800 shadow-sm flex items-center gap-1.5 shrink-0"
                  title={`วันหยุดตรงกับวันที่มีสอน: ${teachingDayGovHolidays.map(h => `${h.date} (${h.name})`).join(', ')}`}
                >
                  <span>🏖️</span>
                  <span>ตรงวันสอน {teachingDayGovHolidays.length} วัน</span>
                </div>
              )}
              {rangeDayNotes.length > 0 && (
                <div
                  className="text-xs text-violet-900 dark:text-violet-300 font-bold bg-violet-50 dark:bg-violet-950/60 px-3 py-2 rounded-2xl border border-violet-200/80 dark:border-violet-800 shadow-sm flex items-center gap-1.5 shrink-0"
                  title={`หมายเหตุวันกิจกรรม/วันพิเศษ: ${rangeDayNotes.map(n => `${n.date} (${n.title})`).join(', ')}`}
                >
                  <span>🎯</span>
                  <span>กิจกรรม/หมายเหตุ {rangeDayNotes.length} วัน</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Teaching Days Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-white/80 dark:bg-slate-800/80 backdrop-blur-md rounded-2xl border border-indigo-100/90 dark:border-slate-700 shadow-sm mt-3">
          <div className="flex items-center gap-2">
            <CalendarIcon className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span className="text-xs font-bold text-slate-800 dark:text-slate-100">วันที่มีตารางสอนของห้องนี้:</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 0, label: 'จันทร์' },
              { id: 1, label: 'อังคาร' },
              { id: 2, label: 'พุธ' },
              { id: 3, label: 'พฤหัสบดี' },
              { id: 4, label: 'ศุกร์' },
              { id: 5, label: 'เสาร์' },
              { id: 6, label: 'อาทิตย์' },
            ].map(day => {
              const isSelected = teachingDays.includes(day.id);
              return (
                <button
                  key={day.id}
                  type="button"
                  onClick={() => {
                    if (isSelected) {
                      if (teachingDays.length > 1) {
                        setTeachingDays((prev: number[]) => prev.filter((d: number) => d !== day.id));
                      }
                    } else {
                      setTeachingDays((prev: number[]) => [...prev, day.id].sort((a: number, b: number) => a - b));
                    }
                  }}
                  className={`px-3 py-1 text-xs font-bold rounded-xl transition-all cursor-pointer ${isSelected
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-500/20'
                    : 'bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-650'
                    }`}
                >
                  {day.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Matrix Grid Table */}
      <div className="glass dark:bg-slate-900/85 overflow-hidden rounded-2xl border border-white/50 dark:border-slate-800 shadow-xl dark:shadow-black/40">
        <div className="p-4 border-b border-indigo-50/50 dark:border-slate-800 bg-white/40 dark:bg-slate-900/60 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Grid className="w-5 h-5 text-indigo-500 dark:text-indigo-400" />
            <span className="font-bold text-slate-800 dark:text-slate-100">ตารางการเช็คชื่อสะสม ({matrixDates.length} คาบเรียน/วัน)</span>
          </div>

          <div className="relative w-64">
            <Search className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              placeholder="ค้นหาชื่อหรือรหัส..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="form-input pl-9 py-1.5 text-xs bg-white/70 dark:bg-slate-800 dark:text-slate-100 border-indigo-100/50 dark:border-slate-700 rounded-xl"
            />
          </div>
        </div>

        {matrixLoading ? (
          <div className="flex flex-col items-center justify-center py-20 space-y-3">
            <Loader2 className="w-10 h-10 animate-spin text-indigo-500" />
            <p className="text-slate-500 dark:text-slate-400 font-semibold animate-pulse text-sm">กำลังคำนวณข้อมูลประวัติ...</p>
          </div>
        ) : matrixDates.length === 0 ? (
          <div className="p-20 text-center">
            <CalendarIcon className="w-16 h-16 text-indigo-200 dark:text-indigo-800 mx-auto mb-4 stroke-1" />
            <h4 className="text-lg font-bold text-slate-700 dark:text-slate-300 mb-1">ไม่พบข้อมูลการเช็คชื่อ</h4>
            <p className="text-slate-600 dark:text-slate-400 text-sm max-w-xs mx-auto">ไม่มีประวัติการบันทึกการเช็คชื่อในช่วงวันที่กำหนด</p>
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[60vh] custom-scrollbar">
            <div style={{ minWidth: `${Math.max(1000, 176 + (matrixDates.length * 96))}px` }}>
              <table className="w-full text-left border-collapse table-fixed">
                <thead>
                  <tr className="bg-indigo-50 dark:bg-slate-900 border-b border-indigo-100/80 dark:border-slate-800 sticky top-0 z-20">
                    <th className="p-4 font-bold text-slate-700 dark:text-slate-200 w-44 sticky left-0 bg-indigo-50 dark:bg-slate-850 z-30 shadow-[2px_0_5px_rgba(0,0,0,0.05)] dark:shadow-[2px_0_5px_rgba(0,0,0,0.4)] border-r border-indigo-100 dark:border-slate-800">
                      นักเรียน ({filteredStudents.length} คน)
                    </th>
                    {matrixDates.map(dateStr => {
                      const dateObj = new Date(dateStr);
                      const day = dateObj.getDate();
                      const month = dateObj.toLocaleDateString('th-TH', { month: 'short' });
                      const holiday = holidayMap[dateStr] || checkThaiHoliday(dateStr);

                      const isGovHoliday = holiday?.type === 'government' || holiday?.type === 'school_holiday';
                      const isActivity = holiday?.type === 'activity';
                      const isNoClass = holiday?.type === 'no_class';
                      const isWeekend = holiday?.type === 'weekend';
                      const headerTooltip = holiday
                        ? `${holiday.name}${holiday.note ? ` — ${holiday.note}` : ''}`
                        : undefined;

                      return (
                        <th
                          key={dateStr}
                          className={`p-3 font-bold text-center w-24 text-xs border-r transition-colors ${isActivity
                            ? 'bg-violet-100/90 dark:bg-violet-950/60 border-violet-200/90 dark:border-violet-800 text-violet-900 dark:text-violet-300'
                            : isNoClass
                              ? 'bg-sky-100/90 dark:bg-sky-950/60 border-sky-200/90 dark:border-sky-800 text-sky-900 dark:text-sky-300'
                              : isGovHoliday
                                ? 'bg-amber-100/90 dark:bg-amber-950/60 border-amber-200/90 dark:border-amber-800 text-amber-900 dark:text-amber-300'
                                : isWeekend
                                  ? 'bg-slate-200/60 dark:bg-slate-800/60 border-slate-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                                  : 'bg-indigo-50/70 dark:bg-slate-850 border-indigo-100/50 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                            }`}
                          title={headerTooltip}
                        >
                          <div className="flex flex-col items-center">
                            <button
                              type="button"
                              onClick={() => {
                                setDate(dateStr);
                                setActiveTab('daily');
                                toast.success(`เปิดหน้าเช็คชื่อวันที่ ${day} ${month}`);
                              }}
                              className="group/btn flex flex-col items-center hover:opacity-85 transition-all cursor-pointer"
                              title={`คลิกเพื่อเปิดหน้าเช็คชื่อทั้งห้องของวันที่ ${day} ${month}`}
                            >
                              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1">
                                {dateObj.toLocaleDateString('th-TH', { weekday: 'short' })}
                                {isActivity && <span>🎯</span>}
                                {isNoClass && <span>📅</span>}
                                {isGovHoliday && <span>🏖️</span>}
                              </span>
                              <span className={`text-sm font-black ${isActivity ? 'text-violet-950 dark:text-violet-200' : isNoClass ? 'text-sky-950 dark:text-sky-200' : isGovHoliday ? 'text-amber-950 dark:text-amber-200' : 'text-indigo-800 dark:text-indigo-300'} group-hover/btn:underline`}>
                                {day} {month}
                              </span>
                              <span className="text-[9px] text-indigo-600 dark:text-indigo-300 font-bold bg-white/90 dark:bg-slate-800 hover:bg-white dark:hover:bg-slate-700 px-1.5 py-0.5 rounded-md border border-indigo-200/80 dark:border-slate-700 mt-0.5 opacity-80 group-hover/btn:opacity-100 shadow-xs">
                                เช็คทั้งห้อง
                              </span>
                            </button>
                            {(isActivity || isNoClass || isGovHoliday) && holiday && (
                              <span
                                className={`text-[9px] font-bold truncate max-w-[84px] leading-tight mt-0.5 ${
                                  isActivity
                                    ? 'text-violet-800 dark:text-violet-300'
                                    : isNoClass
                                      ? 'text-sky-800 dark:text-sky-300'
                                      : 'text-amber-800 dark:text-amber-300'
                                }`}
                                title={headerTooltip}
                              >
                                {holiday.name}
                              </span>
                            )}
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {hasMultipleSections && selectedSectionKey === 'all' ? (
                    visibleSectionGroups.map(grp => {
                      const isCollapsed = Boolean(collapsedSections[grp.key]);
                      return (
                        <Fragment key={grp.key}>
                          <tr className="border-y border-indigo-200/80 dark:border-slate-800 bg-indigo-50/90 dark:bg-slate-800/80">
                            <td className="px-3 py-2 sticky left-0 bg-indigo-100/95 dark:bg-slate-850 z-20 border-r border-indigo-200 dark:border-slate-800 shadow-[4px_0_8px_-2px_rgba(0,0,0,0.06)] dark:shadow-[4px_0_8px_-2px_rgba(0,0,0,0.4)]">
                              <button
                                type="button"
                                onClick={() => toggleSectionCollapse(grp.key)}
                                className="flex items-center justify-between gap-1.5 w-full text-left cursor-pointer"
                                title={isCollapsed ? 'คลิกเพื่อกางรายชื่อห้องนี้' : 'คลิกเพื่อพับเก็บรายชื่อห้องนี้'}
                              >
                                <span className="flex items-center gap-1.5 min-w-0">
                                  <ChevronDown className={`w-3.5 h-3.5 text-indigo-700 dark:text-indigo-400 shrink-0 transition-transform ${isCollapsed ? '-rotate-90' : ''}`} />
                                  <span className="font-extrabold text-xs text-indigo-950 dark:text-indigo-200 truncate">{grp.label}</span>
                                </span>
                                <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-md bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-slate-700 shrink-0">
                                  {grp.students.length} คน
                                </span>
                              </button>
                            </td>
                            <td colSpan={matrixDates.length} className="px-3 py-2 bg-gradient-to-r from-indigo-50/90 to-violet-50/40 dark:from-slate-800/80 dark:to-slate-800/40 text-xs font-bold text-indigo-800 dark:text-indigo-300">
                              <div className="flex items-center gap-2">
                                <span>กลุ่มเรียน: {grp.fullLabel} ({grp.students.length} คน)</span>
                                <button
                                  type="button"
                                  onClick={() => setSelectedSectionKey(grp.key)}
                                  className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-200 underline cursor-pointer"
                                >
                                  ดูเฉพาะห้องนี้ →
                                </button>
                              </div>
                            </td>
                          </tr>
                          {!isCollapsed && grp.students.map((student, idx) => renderMatrixStudentRow(student, idx, true))}
                        </Fragment>
                      );
                    })
                  ) : (
                    filteredStudents.map((student, idx) => renderMatrixStudentRow(student, idx, false))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

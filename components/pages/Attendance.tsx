'use client';

import { useState, useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Users, AlertCircle } from 'lucide-react';
import toast from '@/lib/toast';
import dynamic from 'next/dynamic';
import OfflineBanner from '@/components/OfflineBanner';

const AttendanceCsvModal = dynamic(() => import('@/components/AttendanceCsvModal'), { ssr: false });
const AttendanceImportModal = dynamic(() => import('@/components/AttendanceImportModal'), { ssr: false });

import {
  Classroom,
  ParsedClassroomName,
  parseClassroomName,
  Student,
  TimetableEntry,
  ActiveTab,
  AutoSaveStatus,
  AttendanceRetroactiveModal,
  AttendanceDayNoteModal,
  AttendanceHistoryModal,
  AttendanceStatsBar,
  AttendanceClassroomSelector,
  AttendanceHeader,
  AttendanceDailyToolbar,
  AttendanceDailyList,
  AttendanceMatrixView,
  AttendanceSkeleton,
  useAttendanceFilters,
  useAttendanceData,
  useAttendanceMutations,
} from './attendance/index';

export { parseClassroomName };
export type { ParsedClassroomName };

export default function Attendance({
  initialClassrooms,
  initialTimetableEntries,
}: {
  initialClassrooms?: Classroom[];
  initialTimetableEntries?: TimetableEntry[];
} = {}) {
  const queryClient = useQueryClient();

  const [selectedClass, setSelectedClass] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return params.get('classroom_id') || '';
    }
    return '';
  });
  const [date, setDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [activeTab, setActiveTab] = useState<ActiveTab>('daily');
  const [matrixEditingCell, setMatrixEditingCell] = useState<{ studentId: string; date: string } | null>(null);
  const [historyStudent, setHistoryStudent] = useState<Student | null>(null);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [exportStartDate, setExportStartDate] = useState('');
  const [exportEndDate, setExportEndDate] = useState('');
  const [showRetroactiveModal, setShowRetroactiveModal] = useState(false);
  const [showDayNoteModal, setShowDayNoteModal] = useState(false);

  const [autoSave, setAutoSave] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('attendance_autosave');
      return saved !== 'false';
    }
    return true;
  });
  const [autoSaveStatus, setAutoSaveStatus] = useState<AutoSaveStatus>('idle');

  useEffect(() => {
    localStorage.setItem('attendance_autosave', String(autoSave));
  }, [autoSave]);

  const cellPopoverRef = useRef<HTMLDivElement>(null);
  const pendingAutoSaveRef = useRef<Map<string, string>>(new Map());
  const dirtyManualIdsRef = useRef<Set<string>>(new Set());

  const {
    searchQuery,
    setSearchQuery,
    classSearch,
    setClassSearch,
    classFilter,
    setClassFilter,
    selectedSectionKey,
    setSelectedSectionKey,
    collapsedSections,
    setCollapsedSections,
    toggleSectionCollapse,
    teachingDays,
    setTeachingDays,
    matrixStartDate,
    setMatrixStartDate,
    matrixEndDate,
    setMatrixEndDate,
  } = useAttendanceFilters();

  const {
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
  } = useAttendanceData({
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
  });

  const {
    saving,
    handleStatusChange,
    handleSave,
    handleMatrixCellUpdate,
    handleMatrixCellDelete,
    handleDeleteHistory,
    handleClearData,
    handleMarkStudents,
    handleMarkAll,
    handleResetDraft,
  } = useAttendanceMutations({
    selectedClass,
    date,
    autoSave,
    setAutoSaveStatus,
    students,
    sectionScopedStudents,
    filteredStudents,
    activeSectionGroup,
    hasMultipleSections,
    attendance,
    setAttendance,
    baselineAttendance,
    setCheckedAtMap,
    attendanceData,
    attendanceRef,
    pendingAutoSaveRef,
    dirtyManualIdsRef,
    matrixStartDate,
    matrixEndDate,
    matrixRecords,
    setMatrixEditingCell,
    historyStudent,
  });

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (cellPopoverRef.current && !cellPopoverRef.current.contains(event.target as Node)) {
        setMatrixEditingCell(null);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const adjustDate = (days: number) => {
    const d = new Date(date);
    d.setDate(d.getDate() + days);
    setDate(d.toISOString().split('T')[0]);
  };

  const setToday = () => setDate(new Date().toISOString().split('T')[0]);
  const setYesterday = () => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    setDate(d.toISOString().split('T')[0]);
  };

  const getStatusDisplay = (status: string) => {
    switch (status) {
      case 'present': return <span className="text-emerald-500 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-lg text-xs font-semibold">มาเรียน</span>;
      case 'late': return <span className="text-amber-600 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-lg text-xs font-semibold">สาย</span>;
      case 'absent': return <span className="text-red-500 bg-red-50 border border-red-200 px-2 py-0.5 rounded-lg text-xs font-semibold">ขาด</span>;
      case 'leave': return <span className="text-blue-500 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-lg text-xs font-semibold">ลา</span>;
      default: return <span className="text-slate-600 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded-lg text-xs font-semibold">{status}</span>;
    }
  };

  const loading = loadingClassrooms && classrooms.length === 0;
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-96 space-y-4">
        <Loader2 className="w-10 h-10 animate-spin text-indigo-500" />
        <p className="text-slate-500 font-medium animate-pulse">กำลังดาวน์โหลดข้อมูลห้องเรียน...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in-up">
      <OfflineBanner
        onSyncComplete={() => {
          queryClient.invalidateQueries({ queryKey: ['attendance-data', selectedClass] });
          queryClient.invalidateQueries({ queryKey: ['attendance-stats', selectedClass] });
          queryClient.invalidateQueries({ queryKey: ['attendance-matrix', selectedClass] });
        }}
      />

      {selectedClass && selectedClassData && activeParsed && (
        <AttendanceHeader
          selectedClass={selectedClass}
          setSelectedClass={setSelectedClass}
          classrooms={classrooms}
          selectedClassData={selectedClassData}
          activeParsed={activeParsed}
          studentsCount={students.length}
          maxAllowedAbsences={maxAllowedAbsences}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          onOpenExportModal={() => {
            setExportStartDate('');
            setExportEndDate('');
            setShowExportModal(true);
          }}
          onOpenImportModal={() => setShowImportModal(true)}
          hasMultipleSections={hasMultipleSections}
          sharedBranch={sharedBranch}
          sectionGroups={sectionGroups}
          selectedSectionKey={selectedSectionKey}
          setSelectedSectionKey={setSelectedSectionKey}
          sectionDailyStatsMap={sectionDailyStatsMap}
          overallDailyMarked={overallDailyMarked}
        />
      )}

      {!selectedClass ? (
        <AttendanceClassroomSelector
          classrooms={classrooms}
          classFilter={classFilter}
          setClassFilter={setClassFilter}
          classSearch={classSearch}
          setClassSearch={setClassSearch}
          todayCount={todayCount}
          pvchCount={pvchCount}
          pvsCount={pvsCount}
          filteredClassrooms={filteredClassrooms}
          todayEntries={todayEntries}
          onSelectClassroom={(classId: string) => {
            setSelectedClass(classId);
            setActiveTab('daily');
          }}
        />
      ) : loadingAttendance && students.length === 0 ? (
        <AttendanceSkeleton />
      ) : students.length === 0 ? (
        <div className="glass p-20 text-center rounded-2xl border border-white/30">
          <AlertCircle className="w-16 h-16 text-amber-400 mx-auto mb-4 stroke-1" />
          <h3 className="text-xl font-bold text-slate-700 mb-1">ไม่พบนักเรียน</h3>
          <p className="text-slate-600 text-sm max-w-sm mx-auto mb-4">ไม่มีรายชื่อนักเรียนอยู่ในห้องเรียนนี้ในระบบขณะนี้</p>
          <a href="#students" className="btn btn-primary px-6 py-2.5 inline-flex items-center gap-2">
            <Users className="w-4 h-4" /> เพิ่มนักเรียนเข้าห้องเรียน
          </a>
        </div>
      ) : activeTab === 'daily' ? (
        <div className="space-y-6">
          <AttendanceDailyToolbar
            date={date}
            setDate={setDate}
            formattedSelectedDate={formattedSelectedDate}
            isToday={isToday}
            isPastDate={isPastDate}
            selectedDateWeekNumber={selectedDateWeekNumber}
            dailyStats={dailyStats}
            activeSectionGroup={activeSectionGroup}
            saving={saving}
            adjustDate={adjustDate}
            setToday={setToday}
            setYesterday={setYesterday}
            onOpenRetroactiveModal={() => setShowRetroactiveModal(true)}
            onClearData={handleClearData}
            dayNote={selectedDateNote}
            onOpenDayNoteModal={() => setShowDayNoteModal(true)}
          />

          <AttendanceStatsBar dailyStats={dailyStats} />

          <AttendanceDailyList
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            filteredStudents={filteredStudents}
            hasMultipleSections={hasMultipleSections}
            selectedSectionKey={selectedSectionKey}
            setSelectedSectionKey={setSelectedSectionKey}
            visibleSectionGroups={visibleSectionGroups}
            collapsedSections={collapsedSections}
            toggleSectionCollapse={toggleSectionCollapse}
            sectionDailyStatsMap={sectionDailyStatsMap}
            activeSectionGroup={activeSectionGroup}
            attendance={attendance}
            checkedAtMap={checkedAtMap}
            getStudentStats={getStudentStats}
            maxAllowedAbsences={maxAllowedAbsences}
            lateToAbsentRatio={lateToAbsentRatio}
            leaveToAbsentRatio={leaveToAbsentRatio}
            onStatusChange={handleStatusChange}
            onViewHistory={setHistoryStudent}
            onMarkStudents={handleMarkStudents}
            onMarkAll={handleMarkAll}
            onResetDraft={handleResetDraft}
            autoSave={autoSave}
            setAutoSave={setAutoSave}
            autoSaveStatus={autoSaveStatus}
            setAutoSaveStatus={setAutoSaveStatus}
            saving={saving}
            onSave={handleSave}
            dailyStats={dailyStats}
          />
        </div>
      ) : (
        <AttendanceMatrixView
          matrixStartDate={matrixStartDate}
          matrixEndDate={matrixEndDate}
          setMatrixStartDate={setMatrixStartDate}
          setMatrixEndDate={setMatrixEndDate}
          matrixDates={matrixDates}
          teachingDays={teachingDays}
          setTeachingDays={setTeachingDays}
          teachingDayGovHolidays={teachingDayGovHolidays}
          rangeDayNotes={rangeDayNotes}
          holidayMap={holidayMap}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          matrixLoading={loadingMatrix}
          filteredStudents={filteredStudents}
          hasMultipleSections={hasMultipleSections}
          selectedSectionKey={selectedSectionKey}
          setSelectedSectionKey={setSelectedSectionKey}
          visibleSectionGroups={visibleSectionGroups}
          collapsedSections={collapsedSections}
          toggleSectionCollapse={toggleSectionCollapse}
          matrixRecordMap={matrixRecordMap}
          matrixTimeMap={matrixTimeMap}
          matrixEditingCell={matrixEditingCell}
          setMatrixEditingCell={setMatrixEditingCell}
          cellPopoverRef={cellPopoverRef}
          onMatrixCellUpdate={handleMatrixCellUpdate}
          onMatrixCellDelete={handleMatrixCellDelete}
          setDate={setDate}
          setActiveTab={setActiveTab}
        />
      )}

      <AttendanceHistoryModal
        student={historyStudent}
        onClose={() => setHistoryStudent(null)}
        isLoading={loadingHistory}
        records={historyData}
        onDeleteRecord={handleDeleteHistory}
        getStatusDisplay={getStatusDisplay}
      />

      {showExportModal && (
        <AttendanceCsvModal
          isOpen={showExportModal}
          onClose={() => setShowExportModal(false)}
          classroom={selectedClassData ? {
            id: selectedClassData.id,
            name: selectedClassData.name,
            min_attendance_percent: selectedClassData.min_attendance_percent,
            total_classes: selectedClassData.total_classes,
            late_to_absent_ratio: selectedClassData.late_to_absent_ratio,
            leave_to_absent_ratio: selectedClassData.leave_to_absent_ratio,
          } : null}
          initialStartDate={exportStartDate}
          initialEndDate={exportEndDate}
          initialSectionKey={selectedSectionKey}
        />
      )}

      {selectedClass && showImportModal && (
        <AttendanceImportModal
          isOpen={showImportModal}
          onClose={() => setShowImportModal(false)}
          classroomId={selectedClass}
          classroomName={classrooms.find(c => String(c.id) === selectedClass)?.name || 'ห้องเรียน'}
          students={students}
          currentDate={date}
          onSuccess={() => {
            dirtyManualIdsRef.current.clear();
            queryClient.invalidateQueries({ queryKey: ['attendance-data', selectedClass] });
            queryClient.invalidateQueries({ queryKey: ['attendance-stats', selectedClass] });
            queryClient.invalidateQueries({ queryKey: ['attendance-matrix', selectedClass] });
            queryClient.invalidateQueries({ queryKey: ['attendance-history', selectedClass] });
            queryClient.invalidateQueries({ queryKey: ['grades'] });
            toast.success('อัปเดตข้อมูลการเช็คชื่อในตารางเรียบร้อยแล้ว');
          }}
        />
      )}

      {showRetroactiveModal && (
        <AttendanceRetroactiveModal
          isOpen={showRetroactiveModal}
          onClose={() => setShowRetroactiveModal(false)}
          selectedClassData={selectedClassData}
          semesterInfo={semesterInfo}
          date={date}
          setDate={setDate}
          setActiveTab={setActiveTab}
          teachingDays={teachingDays}
          todayStr={todayStr}
        />
      )}

      {selectedClass && showDayNoteModal && (
        <AttendanceDayNoteModal
          isOpen={showDayNoteModal}
          onClose={() => setShowDayNoteModal(false)}
          classroomId={selectedClass}
          selectedClassData={selectedClassData}
          date={date}
          formattedDate={formattedSelectedDate}
          existingNote={selectedDateNote}
        />
      )}
    </div>
  );
}

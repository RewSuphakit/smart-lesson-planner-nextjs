'use client';

import { Fragment } from 'react';
import {
  Loader2, Save, FileText, Settings, Users, BookOpen, AlertCircle, Upload,
  FileSpreadsheet, Grid, Table, CheckCircle2, TrendingUp, Award,
} from 'lucide-react';
import toast from '@/lib/toast';
import dynamic from 'next/dynamic';
import api from '@/services/api';
import { checkThaiHoliday } from '@/lib/thaiHolidays';
import ClassroomCardPicker from '@/components/ClassroomCardPicker';
import SectionSwitcher from '@/components/SectionSwitcher';
import {
  MatrixStudentRow,
  ScoreBlueprintSettingsTab,
  WeeklyFocusView,
  formatThaiFullDateHeader,
  useScoresMatrix,
  type Classroom,
} from './scores/index';
import type { ScoreTimetableEntry } from './scores/useScoresMatrix';

const ScoreExcelModal = dynamic(() => import('@/components/ScoreExcelModal'), { ssr: false });
const ScoreImportModal = dynamic(() => import('@/components/ScoreImportModal'), { ssr: false });
const BlueprintCalculatorModal = dynamic(() => import('@/components/BlueprintCalculatorModal'), { ssr: false });

export default function Scores({
  initialClassrooms,
  initialTimetableEntries,
}: {
  initialClassrooms?: Classroom[];
  initialTimetableEntries?: ScoreTimetableEntry[];
} = {}) {
  const {
    queryClient,
    selectedClass,
    setSelectedClass,
    activeTab,
    viewMode,
    structures,
    setStructures,
    structureSavedInDB,
    selectedLesson,
    scores,
    matrixScores,
    lastSavedTime,
    hasPendingChanges,
    showExcelImportModal,
    setShowExcelImportModal,
    showExportModal,
    setShowExportModal,
    showCalculator,
    setShowCalculator,
    totalAcademicScore,
    setTotalAcademicScore,
    theoryHoursPerWeek,
    setTheoryHoursPerWeek,
    practiceHoursPerWeek,
    setPracticeHoursPerWeek,
    curriculumWeeks,
    setCurriculumWeeks,
    hasMidtermCalculator,
    setHasMidtermCalculator,
    scoreScaleMode,
    setScoreScaleMode,
    standardWeeklyBaseScore,
    setStandardWeeklyBaseScore,
    showAttendance,
    setShowAttendance,
    attendanceDate,
    setAttendanceDate,
    hideAbsentInWeekly,
    setHideAbsentInWeekly,
    semesterStartDate,
    weekDateMap,
    weekAttendanceMap,
    classrooms,
    loadingClassrooms,
    classroomObj,
    calculatedWeekDates,
    matrixLoading,
    refetchMatrix,
    students,
    selectedSectionKey,
    setSelectedSectionKey,
    sectionGroups,
    hasMultipleSections,
    sharedBranch,
    activeSectionGroup,
    sectionScopedStudents,
    isPws,
    hasMidterm,
    analyticsSummary,
    getStudentAttendanceStatus,
    weeklyDisplayedStudents,
    weeklyAttendanceCounts,
    saving,
    currentStruct,
    selectedClassData,
    activeParsed,
    saveStructureMutation,
    saveStructure,
    saveScores,
    handleStartDateChange,
    handleFillZeroForAbsentees,
    handleFillSingleStudentZero,
    handleStructureChange,
    handleMatrixScoreChange,
    handleWeeklyScoreChange,
    handleClassroomSelectChange,
    handleTabChange,
    handleViewModeChange,
    handleLessonChange,
    handleOpenCalculator,
    calculateBlueprint,
  } = useScoresMatrix(initialClassrooms, initialTimetableEntries);

  if (loadingClassrooms) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-500" />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in-up">
      {/* Active Classroom Bar */}
      {selectedClass && selectedClassData && activeParsed && (
        <div className="glass p-5 sm:p-6 rounded-3xl border border-indigo-100/80 bg-white/95 shadow-xl shadow-indigo-100/20 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3.5 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-purple-600 text-white flex items-center justify-center shadow-lg shadow-indigo-500/25 shrink-0">
                <BookOpen className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {activeParsed.code && (
                    <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200/80 shadow-2xs">
                      {activeParsed.code}
                    </span>
                  )}
                  <span className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full border shadow-2xs ${activeParsed.curriculumType === 'pvs'
                    ? 'bg-purple-50 text-purple-700 border-purple-200'
                    : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                    }`}>
                    {activeParsed.curriculumType === 'pvs' ? 'ปวส.' : 'ปวช.'}
                  </span>
                  {activeParsed.groupName && (
                    <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200/80 shadow-2xs">
                      {activeParsed.groupName}
                    </span>
                  )}
                  <span className="text-xs font-semibold text-slate-500 ml-1">
                    (👥 {selectedClassData.student_count || students.length || 0} คน)
                  </span>
                </div>
                <h2 className="text-base sm:text-xl font-black text-slate-800 leading-tight mt-1 truncate" title={activeParsed.subjectTitle}>
                  {activeParsed.subjectTitle}
                </h2>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
              <div className="relative">
                <select
                  value={selectedClass}
                  onChange={e => handleClassroomSelectChange(e.target.value)}
                  className="form-input text-xs font-bold py-2 pl-3 pr-8 bg-white/90 hover:bg-white border-slate-200 rounded-xl focus:border-indigo-400 focus:ring focus:ring-indigo-200/50 transition-all text-slate-700 cursor-pointer shadow-xs max-w-[200px] sm:max-w-[260px] truncate"
                  title="สลับห้องเรียนเร็ว"
                >
                  {classrooms.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => setSelectedClass('')}
                className="flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl bg-indigo-50/80 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/70 transition-all shadow-xs cursor-pointer shrink-0"
                title="ย้อนกลับไปดูการ์ดห้องเรียนทั้งหมด"
              >
                <Grid className="w-3.5 h-3.5 text-indigo-600" />
                <span>การ์ดทั้งหมด</span>
              </button>
            </div>
          </div>

          {hasMultipleSections && (
            <>
              <div className="border-t border-slate-100/90" />
              <div className="pt-0.5">
                <SectionSwitcher
                  sectionGroups={sectionGroups}
                  selectedSectionKey={selectedSectionKey}
                  onSelectSection={setSelectedSectionKey}
                  totalStudentsCount={students.length}
                  sharedBranch={sharedBranch}
                  themeColor="indigo"
                  label="แยกห้องบันทึกคะแนน:"
                  rightContent={
                    activeSectionGroup ? (
                      <span className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                        กำลังบันทึกคะแนนห้อง: <span className="text-indigo-700 font-extrabold bg-indigo-50 px-2.5 py-0.5 rounded-lg border border-indigo-200/70">{activeSectionGroup.label}</span>
                        <span className="text-slate-400">({activeSectionGroup.students.length} คน)</span>
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400 font-medium">
                        (แสดงนักเรียนทุกห้องย่อยรวมกัน)
                      </span>
                    )
                  }
                />
              </div>
            </>
          )}
        </div>
      )}

      {/* Classroom Card Picker */}
      {!selectedClass && (
        <ClassroomCardPicker
          classrooms={classrooms}
          onSelect={(id) => handleClassroomSelectChange(id)}
          title="เลือกห้องเรียนเพื่อจัดการคะแนน"
          subtitle=""
          icon={<BookOpen className="w-6 h-6" />}
          themeColor="indigo"
          actionText="เปิดสมุดคะแนนห้องนี้"
        />
      )}

      {selectedClass && (
        <>
          {/* Analytics Summary Header Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="glass p-4 rounded-2xl border border-indigo-100 flex items-center gap-3 bg-gradient-to-br from-indigo-50/80 to-purple-50/50">
              <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-600 flex items-center justify-center shrink-0">
                <TrendingUp className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500">คะแนนเฉลี่ยห้อง (Mean)</p>
                <p className="text-xl font-extrabold text-indigo-700">
                  {analyticsSummary.avgScore} <span className="text-xs font-normal text-slate-500">/ {analyticsSummary.totalMaxScore}</span>
                </p>
              </div>
            </div>

            <div className="glass p-4 rounded-2xl border border-indigo-100 flex items-center gap-3 bg-gradient-to-br from-emerald-50/80 to-teal-50/50">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500">อัตราการกรอกคะแนน</p>
                <p className="text-xl font-extrabold text-emerald-700">{analyticsSummary.completionRate}%</p>
              </div>
            </div>

            <div className="glass p-4 rounded-2xl border border-indigo-100 flex items-center gap-3 bg-gradient-to-br from-amber-50/80 to-orange-50/50">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center shrink-0">
                <Award className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500">คะแนนสูงสุด / ต่ำสุด</p>
                <p className="text-lg font-bold text-slate-800">
                  <span className="text-emerald-600">{analyticsSummary.highestScore}</span> / <span className="text-rose-500">{analyticsSummary.lowestScore}</span>
                </p>
              </div>
            </div>

            <div className="glass p-4 rounded-2xl border border-indigo-100 flex items-center gap-3 bg-gradient-to-br from-blue-50/80 to-indigo-50/50">
              <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-600 flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500">จำนวนนักเรียน{activeSectionGroup ? ` (${activeSectionGroup.label})` : 'ทั้งหมด'}</p>
                <p className="text-xl font-extrabold text-slate-800">{sectionScopedStudents.length} คน</p>
              </div>
            </div>
          </div>

          {/* Navigation Bar & Mode Controls */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-b border-indigo-100 pb-3">
            <div className="flex gap-2">
              <button
                onClick={() => handleTabChange('entry')}
                className={`flex items-center gap-2 px-4 py-2 font-medium rounded-xl transition-all ${activeTab === 'entry'
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/20'
                  : 'text-slate-600 hover:bg-indigo-50'
                  }`}
              >
                <FileText className="w-4 h-4" /> ตารางกรอกคะแนน
              </button>
              <button
                onClick={() => handleTabChange('settings')}
                className={`flex items-center gap-2 px-4 py-2 font-medium rounded-xl transition-all ${activeTab === 'settings'
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/20'
                  : 'text-slate-600 hover:bg-indigo-50'
                  }`}
              >
                <Settings className="w-4 h-4" /> ตั้งค่าคะแนนเต็ม (Blueprint)
              </button>
            </div>

            {activeTab === 'entry' && (
              <div className="flex items-center gap-2 bg-indigo-50/80 p-1 rounded-xl border border-indigo-100">
                <button
                  onClick={() => handleViewModeChange('matrix')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${viewMode === 'matrix' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                    }`}
                >
                  <Grid className="w-3.5 h-3.5" /> ตารางรวมทั้งเทอม (Excel View)
                </button>
                <button
                  onClick={() => handleViewModeChange('weekly')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${viewMode === 'weekly' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                    }`}
                >
                  <Table className="w-3.5 h-3.5" /> โฟกัสรายสัปดาห์ (Weekly Focus)
                </button>
              </div>
            )}
          </div>

          {activeTab === 'settings' && (
            <ScoreBlueprintSettingsTab
              structures={structures}
              setStructures={setStructures}
              setCurriculumWeeks={setCurriculumWeeks}
              isPws={isPws}
              saving={saving}
              onOpenCalculator={handleOpenCalculator}
              onOpenExcelImportModal={() => setShowExcelImportModal(true)}
              onSaveStructure={saveStructure}
              onStructureChange={handleStructureChange}
            />
          )}

          {activeTab === 'entry' && (
            <div className="space-y-4">
              {!structureSavedInDB && (
                <div className="flex items-start gap-3 p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 animate-fade-in-up">
                  <AlertCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-amber-800 font-bold text-sm">⚠️ ยังไม่ได้บันทึกโครงสร้างคะแนน!</p>
                    <p className="text-amber-700/80 text-xs mt-1">กรุณาไปที่แท็บ <strong>&quot;ตั้งค่าคะแนนเต็ม (Blueprint)&quot;</strong> แล้วกดปุ่ม <strong>&quot;บันทึกโครงสร้าง&quot;</strong> เพื่อให้ระบบมีเกณฑ์คะแนนเต็มในการคำนวณเกรด</p>
                  </div>
                </div>
              )}

              {/* Control Action Toolbar */}
              <div className="glass p-4 rounded-2xl border border-indigo-100 flex flex-wrap items-center justify-between gap-3 bg-white">
                <div className="flex items-center gap-2.5 flex-wrap">
                  {saving && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-indigo-700 font-bold bg-indigo-50 px-3 py-1.5 rounded-xl border border-indigo-200 animate-pulse shadow-2xs">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" /> กำลังบันทึกข้อมูล...
                    </span>
                  )}

                  {!saving && !hasPendingChanges && lastSavedTime && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700 font-semibold bg-emerald-50/90 px-3 py-1.5 rounded-xl border border-emerald-200 shadow-2xs">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> บันทึกล่าสุดเมื่อ {lastSavedTime}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 bg-indigo-50 px-3 py-1.5 rounded-xl border border-indigo-200 text-xs font-bold text-indigo-900 shadow-2xs">
                    <span>📅 วันเริ่มสอน:</span>
                    <input
                      type="date"
                      value={semesterStartDate}
                      onChange={e => handleStartDateChange(e.target.value)}
                      className="form-input py-0.5 px-2 bg-white border-indigo-300 rounded-lg text-xs font-semibold text-slate-800 focus:outline-none focus:border-indigo-500 shadow-2xs cursor-pointer"
                      title="เลือกวันเริ่มต้นสอนของภาคเรียน เพื่อให้ระบบคำนวณวันที่ของทั้ง 18 สัปดาห์อัตโนมัติ"
                    />
                  </div>
                  <button
                    onClick={() => handleFillZeroForAbsentees()}
                    className="btn bg-rose-50 text-rose-600 hover:bg-rose-100 border border-rose-200 text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm"
                    title="กรอกคะแนน 0 ให้อัตโนมัติสำหรับนักเรียนที่มีประวัติขาดเรียนหรือลา"
                  >
                    <AlertCircle className="w-3.5 h-3.5 text-rose-500" /> ⚡ กรอก 0 คนขาดเรียน
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowExcelImportModal(true)}
                    className="btn bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 text-xs flex items-center gap-1.5 font-bold shadow-xs cursor-pointer"
                    title="เปิดหน้าต่างนำเข้าคะแนนจาก Excel พร้อมดูตัวอย่างรูปแบบและดาวน์โหลดเทมเพลต"
                  >
                    <Upload className="w-3.5 h-3.5 text-emerald-600" />
                    <span>นำเข้าคะแนน (Excel) & ตัวอย่างไฟล์</span>
                  </button>
                  <button onClick={() => setShowExportModal(true)} className="btn bg-indigo-50 text-indigo-600 hover:bg-indigo-100 border border-indigo-200 text-xs flex items-center gap-1.5 font-semibold shadow-2xs">
                    <FileSpreadsheet className="w-3.5 h-3.5" /> พรีวิว & ส่งออก Excel
                  </button>
                  <button
                    onClick={saveScores}
                    disabled={saving}
                    className={`btn text-xs flex items-center gap-1.5 shadow-md ${hasPendingChanges
                      ? 'bg-indigo-600 hover:bg-indigo-700 text-white ring-2 ring-indigo-400/50 font-bold animate-pulse shadow-indigo-500/30'
                      : 'btn-primary shadow-indigo-500/20'
                      }`}
                  >
                    {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    บันทึกคะแนน
                  </button>
                </div>
              </div>

              {viewMode === 'matrix' && (
                <div className="glass rounded-2xl border border-indigo-100 overflow-hidden shadow-sm bg-white">
                  <div className="p-4 border-b border-indigo-100 bg-indigo-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="font-bold text-slate-800 text-base flex items-center gap-2">
                        <Grid className="w-4 h-4 text-indigo-600" />
                        ตารางคะแนนรวมทั้งเทอม (Full Term Spreadsheet Matrix)
                      </h3>
                      <p className="text-xs text-slate-500">สามารถพิมพ์กรอกคะแนนได้ทุกช่อง ระบบจะคำนวณคะแนนรวมให้อัตโนมัติ</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleFillZeroForAbsentees()}
                        className="btn bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 text-xs py-1.5 px-3 rounded-xl font-bold flex items-center gap-1.5 transition-all shadow-2xs active:scale-95 cursor-pointer"
                        title="ตรวจจับและเติม 0 ให้อัตโนมัติทุกสัปดาห์ที่มีการเช็คชื่อว่า ขาด หรือ ลา"
                      >
                        ⚡ ใส่ 0 คนขาด/ลา ทุกสัปดาห์
                      </button>
                    </div>
                  </div>

                  <div className="md:hidden p-3 bg-amber-50 border-b border-amber-200/80 flex items-center justify-between gap-2 text-xs text-amber-900">
                    <span className="font-medium">
                      💡 บนโทรศัพท์ แนะนำใช้ <strong>&quot;โฟกัสรายสัปดาห์&quot;</strong> เพื่อกรอกคะแนนได้สะดวกที่สุด
                    </span>
                    <button
                      type="button"
                      onClick={() => handleViewModeChange('weekly')}
                      className="px-2.5 py-1 bg-white border border-amber-300 rounded-lg font-bold text-amber-900 shadow-2xs shrink-0 active:scale-95"
                    >
                      สลับโหมด
                    </button>
                  </div>

                  {matrixLoading ? (
                    <div className="p-16 text-center text-indigo-500 flex flex-col items-center gap-3">
                      <Loader2 className="w-9 h-9 animate-spin text-indigo-600" />
                      <span className="text-sm font-semibold text-slate-700">กำลังโหลดข้อมูลคะแนนและโครงสร้างทั้งเทอม...</span>
                    </div>
                  ) : (
                    <div
                      className="overflow-x-auto max-h-[620px] overflow-y-auto relative scrollbar-thin"
                      style={{
                        overscrollBehavior: 'contain',
                        contain: 'paint',
                        WebkitOverflowScrolling: 'touch',
                        touchAction: 'pan-x pan-y',
                      }}
                    >
                      <table
                        className="text-left border-separate border-spacing-0 text-xs table-fixed"
                        style={{
                          width: 120 + 200 + (structures.length * 104) + (hasMidterm ? 280 : 205),
                          minWidth: 120 + 200 + (structures.length * 104) + (hasMidterm ? 280 : 205),
                        }}
                      >
                        <colgroup>
                          <col style={{ width: 120, minWidth: 120, maxWidth: 120 }} />
                          <col style={{ width: 200, minWidth: 200, maxWidth: 200 }} />
                          {structures.map(s => (
                            <Fragment key={s.lesson_number}>
                              <col style={{ width: 52, minWidth: 52, maxWidth: 52 }} />
                              <col style={{ width: 52, minWidth: 52, maxWidth: 52 }} />
                            </Fragment>
                          ))}
                          {hasMidterm && <col style={{ width: 75, minWidth: 75, maxWidth: 75 }} />}
                          <col style={{ width: 75, minWidth: 75, maxWidth: 75 }} />
                          <col style={{ width: 65, minWidth: 65, maxWidth: 65 }} />
                          <col style={{ width: 65, minWidth: 65, maxWidth: 65 }} />
                        </colgroup>
                        <thead className="sticky top-0 z-30 bg-indigo-100">
                          <tr className="h-[44px] bg-indigo-100">
                            <th
                              rowSpan={2}
                              className="p-3 sticky top-0 left-0 z-40 bg-indigo-100 shadow-[4px_0_8px_-2px_rgba(0,0,0,0.08)] text-center font-bold border-r border-indigo-200 text-slate-700"
                              style={{ left: 0, top: 0, width: 120, minWidth: 120, maxWidth: 120, backgroundColor: '#e0e7ff', backfaceVisibility: 'hidden' }}
                            >
                              รหัส
                            </th>
                            <th
                              rowSpan={2}
                              className="p-3 sticky top-0 z-40 bg-indigo-100 shadow-[4px_0_8px_-2px_rgba(0,0,0,0.08)] font-bold border-r border-indigo-200 text-slate-700 text-left pl-3"
                              style={{ left: 120, top: 0, width: 200, minWidth: 200, maxWidth: 200, backgroundColor: '#e0e7ff', backfaceVisibility: 'hidden' }}
                            >
                              ชื่อ-นามสกุล
                            </th>
                            {structures.map(struct => {
                              const dateStr = calculatedWeekDates[struct.lesson_number] || weekDateMap[struct.lesson_number];
                              const dateInfo = formatThaiFullDateHeader(dateStr);
                              const holiday = dateStr ? checkThaiHoliday(dateStr) : null;
                              return (
                                <th
                                  key={struct.lesson_number}
                                  colSpan={2}
                                  className="p-2 text-center border-l border-indigo-200 font-bold sticky top-0 z-20 bg-indigo-100 text-slate-800"
                                  style={{ top: 0, height: 44, width: 104, minWidth: 104, maxWidth: 104, backgroundColor: '#e0e7ff', backfaceVisibility: 'hidden' }}
                                >
                                  <div className="flex flex-col items-center gap-0.5">
                                    <span className="text-xs font-black text-slate-800">W{struct.lesson_number}</span>
                                    {dateInfo ? (
                                      <span
                                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border inline-flex items-center gap-1 shadow-2xs ${holiday
                                          ? 'bg-amber-100 text-amber-800 border-amber-300'
                                          : 'bg-white text-indigo-800 border-indigo-200'
                                          }`}
                                        title={holiday ? `วันหยุด: ${holiday.name}` : `วันที่สอน: ${dateStr}`}
                                      >
                                        {holiday ? '🏖️' : ''} {dateInfo.label}
                                      </span>
                                    ) : (
                                      <span className="text-[10px] font-normal text-slate-400">
                                        ({struct.max_assignment_score}/{struct.max_post_test_score})
                                      </span>
                                    )}
                                  </div>
                                </th>
                              );
                            })}
                            {hasMidterm && (
                              <th
                                rowSpan={2}
                                className="p-3 text-center border-l border-indigo-200 bg-cyan-100 font-bold sticky top-0 z-20 text-cyan-950"
                                style={{ top: 0, width: 75, minWidth: 75, maxWidth: 75, backgroundColor: '#cffafe', backfaceVisibility: 'hidden' }}
                                title="คะแนนสอบกลางภาค (สัปดาห์ที่ 9 สำหรับ ปวช.)"
                              >
                                <div className="flex flex-col items-center">
                                  <span>กลางภาค</span>
                                  <span className="text-[10px] font-normal text-cyan-800">(W9)</span>
                                </div>
                              </th>
                            )}
                            <th
                              rowSpan={2}
                              className="p-3 text-center bg-blue-100 font-bold sticky top-0 z-20 text-blue-950"
                              style={{ top: 0, width: 75, minWidth: 75, maxWidth: 75, backgroundColor: '#dbeafe', backfaceVisibility: 'hidden' }}
                              title={`คะแนนสอบปลายภาค (${isPws ? 'สัปดาห์ที่ 15' : 'สัปดาห์ที่ 18'})`}
                            >
                              <div className="flex flex-col items-center">
                                <span>ปลายภาค</span>
                                <span className="text-[10px] font-normal text-blue-800">({isPws ? 'W15' : 'W18'})</span>
                              </div>
                            </th>
                            <th
                              rowSpan={2}
                              className="p-3 text-center bg-pink-100 font-bold sticky top-0 z-20 text-pink-950"
                              style={{ top: 0, width: 65, minWidth: 65, maxWidth: 65, backgroundColor: '#fce7f3', backfaceVisibility: 'hidden' }}
                              title="กรอกหรือคำนวณคะแนนจิตพิสัยอัตโนมัติได้ที่เมนู ตัดเกรด"
                            >
                              จิตพิสัย
                            </th>
                            <th
                              rowSpan={2}
                              className="p-3 text-center bg-indigo-200 font-extrabold text-indigo-950 sticky top-0 z-20"
                              style={{ top: 0, width: 65, minWidth: 65, maxWidth: 65, backgroundColor: '#c7d2fe', backfaceVisibility: 'hidden' }}
                            >
                              รวมคะแนน
                            </th>
                          </tr>
                          <tr className="h-[26px] bg-indigo-50">
                            {structures.map(struct => (
                              <Fragment key={struct.lesson_number}>
                                <th
                                  className="p-1 text-center border-l border-indigo-200 text-emerald-700 font-semibold sticky z-20 bg-indigo-50 border-b"
                                  style={{ top: 44, width: 52, minWidth: 52, maxWidth: 52, backgroundColor: '#eef2ff', backfaceVisibility: 'hidden' }}
                                >
                                  งาน
                                </th>
                                <th
                                  className="p-1 text-center text-amber-700 font-semibold sticky z-20 bg-indigo-50 border-b border-l border-indigo-200/50"
                                  style={{ top: 44, width: 52, minWidth: 52, maxWidth: 52, backgroundColor: '#eef2ff', backfaceVisibility: 'hidden' }}
                                >
                                  สอบ
                                </th>
                              </Fragment>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {sectionScopedStudents.map((student, idx) => (
                            <MatrixStudentRow
                              key={student.id}
                              student={student}
                              idx={idx}
                              structures={structures}
                              matrixScores={matrixScores}
                              onScoreChange={handleMatrixScoreChange}
                              hasMidterm={hasMidterm}
                            />
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {viewMode === 'weekly' && (
                <WeeklyFocusView
                  structures={structures}
                  selectedLesson={selectedLesson}
                  onLessonChange={handleLessonChange}
                  calculatedWeekDates={calculatedWeekDates}
                  weekDateMap={weekDateMap}
                  currentStruct={currentStruct}
                  showAttendance={showAttendance}
                  setShowAttendance={setShowAttendance}
                  attendanceDate={attendanceDate}
                  setAttendanceDate={setAttendanceDate}
                  weeklyAttendanceCounts={weeklyAttendanceCounts}
                  hideAbsentInWeekly={hideAbsentInWeekly}
                  setHideAbsentInWeekly={setHideAbsentInWeekly}
                  studentsCount={sectionScopedStudents.length}
                  weeklyDisplayedStudents={weeklyDisplayedStudents}
                  scores={scores}
                  getStudentAttendanceStatus={getStudentAttendanceStatus}
                  onFillZeroForAbsentees={handleFillZeroForAbsentees}
                  onFillSingleStudentZero={handleFillSingleStudentZero}
                  onWeeklyScoreChange={handleWeeklyScoreChange}
                />
              )}
            </div>
          )}

          {showCalculator && (
            <BlueprintCalculatorModal
              isOpen={showCalculator}
              onClose={() => setShowCalculator(false)}
              curriculumWeeks={curriculumWeeks}
              setCurriculumWeeks={setCurriculumWeeks}
              hasMidterm={hasMidtermCalculator}
              setHasMidterm={setHasMidtermCalculator}
              scoreScaleMode={scoreScaleMode}
              setScoreScaleMode={setScoreScaleMode}
              standardWeeklyBaseScore={standardWeeklyBaseScore}
              setStandardWeeklyBaseScore={setStandardWeeklyBaseScore}
              totalAcademicScore={totalAcademicScore}
              setTotalAcademicScore={setTotalAcademicScore}
              theoryHoursPerWeek={theoryHoursPerWeek}
              setTheoryHoursPerWeek={setTheoryHoursPerWeek}
              practiceHoursPerWeek={practiceHoursPerWeek}
              setPracticeHoursPerWeek={setPracticeHoursPerWeek}
              onCalculate={(tWeeks, midExam) => {
                calculateBlueprint(tWeeks);
                if (!isPws && selectedClass) {
                  const currentWeight = Number(classroomObj?.midterm_weight ?? 0);
                  if (midExam && currentWeight === 0) {
                    api.put(`/classrooms/${selectedClass}`, { midterm_weight: 15 })
                      .then(() => {
                        queryClient.invalidateQueries({ queryKey: ['classrooms'] });
                        queryClient.invalidateQueries({ queryKey: ['grades', selectedClass] });
                      })
                      .catch((err) => console.error('Failed to update midterm_weight:', err));
                  } else if (!midExam && currentWeight > 0) {
                    api.put(`/classrooms/${selectedClass}`, { midterm_weight: 0 })
                      .then(() => {
                        queryClient.invalidateQueries({ queryKey: ['classrooms'] });
                        queryClient.invalidateQueries({ queryKey: ['grades', selectedClass] });
                      })
                      .catch((err) => console.error('Failed to update midterm_weight:', err));
                  }
                }
              }}
            />
          )}

          {showExportModal && (
            <ScoreExcelModal
              isOpen={showExportModal}
              onClose={() => setShowExportModal(false)}
              classroom={classroomObj || null}
              students={sectionScopedStudents}
              structures={structures}
              matrixScores={matrixScores}
              calculatedWeekDates={calculatedWeekDates}
              weekAttendanceMap={weekAttendanceMap}
              analyticsSummary={analyticsSummary}
            />
          )}

          {selectedClass && showExcelImportModal && (
            <ScoreImportModal
              isOpen={showExcelImportModal}
              onClose={() => setShowExcelImportModal(false)}
              classroomName={classroomObj?.name || 'ห้องเรียน'}
              students={students}
              structures={structures}
              onImportScores={async (importedScores, type) => {
                await api.post(`/scores?classroom_id=${selectedClass}`, {
                  classroom_id: selectedClass,
                  scores: importedScores.map(d => ({
                    student_id: d.student_id,
                    lesson_number: d.lesson_number,
                    ...(type === 'assignment' ? { assignment_score: d.assignment_score } : { post_test_score: d.post_test_score }),
                  })),
                });
                toast.success(`นำเข้าคะแนนสำเร็จ ${importedScores.length} รายการ`);
                queryClient.invalidateQueries({ queryKey: ['grades'] });
                queryClient.invalidateQueries({ queryKey: ['affective-students', selectedClass] });
                queryClient.invalidateQueries({ queryKey: ['dashboard'] });
                refetchMatrix();
              }}
              onImportBlueprint={(newStructs) => {
                setStructures(newStructs);
                saveStructureMutation.mutate(newStructs);
              }}
            />
          )}
        </>
      )}
    </div>
  );
}

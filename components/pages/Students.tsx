'use client';

import dynamic from 'next/dynamic';
import { Plus, Trash2, Upload, FileSpreadsheet } from 'lucide-react';
import Pagination from '@/components/Pagination';
import {
  Classroom,
  EMPTY_STUDENT_FORM,
  StudentsPageResponse,
  StudentFilterBar,
  StudentFormModal,
  StudentImportModal,
  StudentTable,
  useStudents,
} from './students/index';

const StudentExcelModal = dynamic(() => import('@/components/StudentExcelModal'), { ssr: false });

export default function Students({
  initialClassrooms,
  initialStudentsPage,
}: {
  initialClassrooms?: Classroom[];
  initialStudentsPage?: StudentsPageResponse | null;
} = {}) {
  const {
    showForm,
    setShowForm,
    showImportForm,
    setShowImportForm,
    showExportModal,
    setShowExportModal,
    editing,
    setEditing,
    search,
    setSearch,
    filterClassroomId,
    setFilterClassroomId,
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
    currentPage,
    setCurrentPage,
    itemsPerPage,
    setItemsPerPage,
    form,
    setForm,
    showEmojiPicker,
    setShowEmojiPicker,
    isCompressingSingle,
    singlePhotoInputRef,
    importData,
    setImportData,
    importClassroomId,
    setImportClassroomId,
    isMatchingPhotos,
    bulkPhotoInputRef,
    exampleFormatTab,
    setExampleFormatTab,
    paginatedStudents,
    totalFilteredStudents,
    totalAllStudents,
    classrooms,
    branches,
    gradeLevels,
    branchGroups,
    gradeLevelGroups,
    isLoading,
    isMutating,
    isSaving,
    isBulkAssigning,
    isBulkMetaSaving,
    isBulkDeleting,
    isImporting,
    handleSubmit,
    handleSinglePhotoChange,
    handleBulkPhotosUpload,
    handleEdit,
    handleDelete,
    handleToggleSelect,
    handleSelectAll,
    handleBulkAssign,
    handleBulkMetaSave,
    handleBulkDelete,
    handleDeleteAll,
    handleDownloadExcelTemplate,
    handleDownloadCsvTemplate,
    handleFileUpload,
    handleImportSubmit,
  } = useStudents({ initialClassrooms, initialStudentsPage });

  if (isLoading) {
    return (
      <div className="space-y-4">
        {[1, 2, 3].map(i => <div key={i} className="skeleton h-24 rounded-2xl" />)}
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in-up">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 mb-1">นักเรียน</h1>
          <p className="text-slate-500 text-sm">
            ทั้งหมด {totalAllStudents} คน{totalFilteredStudents !== totalAllStudents ? ` (ตรงตามตัวกรอง ${totalFilteredStudents} คน)` : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          {totalAllStudents > 0 && (
            <button
              onClick={handleDeleteAll}
              disabled={isMutating}
              className="btn bg-red-500/10 hover:bg-red-500 text-red-500 hover:text-white border border-red-500/20 flex-1 sm:flex-none flex items-center justify-center gap-1.5"
            >
              <Trash2 className="w-4 h-4" />
              <span>ลบทั้งหมด</span>
            </button>
          )}
          <button
            onClick={() => setShowExportModal(true)}
            className="btn bg-emerald-600 hover:bg-emerald-700 text-white flex-1 sm:flex-none flex items-center gap-1.5 shadow-sm shadow-emerald-600/20 font-bold text-xs"
            title="พรีวิวตัวอย่างตาราง Excel ก่อนส่งออก"
          >
            <FileSpreadsheet className="w-4 h-4" /> พรีวิว & ส่งออก Excel
          </button>
          <button
            onClick={() => { setShowImportForm(true); setImportData([]); setImportClassroomId(''); }}
            className="btn bg-white hover:bg-indigo-50 text-slate-800 border border-slate-200/80 flex-1 sm:flex-none flex items-center gap-1.5 shadow-2xs hover:shadow-xs transition-all font-bold text-xs"
            title="นำเข้ารายชื่อนักเรียนจากไฟล์ Excel / CSV และดาวน์โหลดเทมเพลตตัวอย่าง"
          >
            <Upload className="w-4 h-4 text-indigo-600" /> นำเข้าไฟล์ & ตัวอย่าง
          </button>
          <button
            onClick={() => { setForm(EMPTY_STUDENT_FORM); setEditing(null); setShowForm(true); }}
            className="btn btn-primary flex-1 sm:flex-none"
            id="add-student-btn"
          >
            <Plus className="w-4 h-4" /> เพิ่มนักเรียน
          </button>
        </div>
      </div>

      <StudentFilterBar
        search={search}
        setSearch={setSearch}
        filterClassroomId={filterClassroomId}
        setFilterClassroomId={setFilterClassroomId}
        classrooms={classrooms}
        branchGroups={branchGroups}
        gradeLevelGroups={gradeLevelGroups}
        filterBranch={filterBranch}
        setFilterBranch={setFilterBranch}
        filterGradeLevel={filterGradeLevel}
        setFilterGradeLevel={setFilterGradeLevel}
        selectedStudents={selectedStudents}
        setSelectedStudents={setSelectedStudents}
        bulkAssignClassroomId={bulkAssignClassroomId}
        setBulkAssignClassroomId={setBulkAssignClassroomId}
        bulkGradeLevel={bulkGradeLevel}
        setBulkGradeLevel={setBulkGradeLevel}
        bulkBranch={bulkBranch}
        setBulkBranch={setBulkBranch}
        gradeLevels={gradeLevels}
        branches={branches}
        isMutating={isMutating}
        isBulkAssigning={isBulkAssigning}
        isBulkMetaSaving={isBulkMetaSaving}
        isBulkDeleting={isBulkDeleting}
        onBulkAssign={handleBulkAssign}
        onBulkMetaSave={handleBulkMetaSave}
        onBulkDelete={handleBulkDelete}
      />

      <StudentTable
        students={paginatedStudents}
        selectedStudents={selectedStudents}
        classrooms={classrooms}
        onSelectAll={handleSelectAll}
        onToggleSelect={handleToggleSelect}
        onEdit={handleEdit}
        onDelete={handleDelete}
      />

      {totalFilteredStudents > 0 && (
        <Pagination
          currentPage={currentPage}
          totalItems={totalFilteredStudents}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
          onPageSizeChange={(size) => { setItemsPerPage(size); setCurrentPage(1); }}
        />
      )}

      <StudentFormModal
        isOpen={showForm}
        editing={editing}
        form={form}
        setForm={setForm}
        showEmojiPicker={showEmojiPicker}
        setShowEmojiPicker={setShowEmojiPicker}
        isCompressingSingle={isCompressingSingle}
        isSaving={isSaving}
        singlePhotoInputRef={singlePhotoInputRef}
        gradeLevels={gradeLevels}
        branches={branches}
        classrooms={classrooms}
        onClose={() => setShowForm(false)}
        onSubmit={handleSubmit}
        onSinglePhotoChange={handleSinglePhotoChange}
      />

      <StudentImportModal
        isOpen={showImportForm}
        importData={importData}
        setImportData={setImportData}
        importClassroomId={importClassroomId}
        setImportClassroomId={setImportClassroomId}
        exampleFormatTab={exampleFormatTab}
        setExampleFormatTab={setExampleFormatTab}
        isMatchingPhotos={isMatchingPhotos}
        isImporting={isImporting}
        bulkPhotoInputRef={bulkPhotoInputRef}
        classrooms={classrooms}
        onClose={() => setShowImportForm(false)}
        onDownloadExcelTemplate={handleDownloadExcelTemplate}
        onDownloadCsvTemplate={handleDownloadCsvTemplate}
        onFileUpload={handleFileUpload}
        onBulkPhotosUpload={handleBulkPhotosUpload}
        onImportSubmit={handleImportSubmit}
      />

      {showExportModal && (
        <StudentExcelModal
          isOpen={showExportModal}
          onClose={() => setShowExportModal(false)}
          classrooms={classrooms}
          filterClassroomId={filterClassroomId}
          selectedStudentIds={selectedStudents}
        />
      )}
    </div>
  );
}

'use client';

import { useState, useMemo, useRef, useDeferredValue, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import api from '@/services/api';
import { useSemester } from '@/context/SemesterContext';
import { matchInitialClassroomsForSemester } from '@/lib/classroom';
import toast from '@/lib/toast';
import { compressImageFile, findMatchingStudentIndex } from '@/lib/avatarCompression';
import { combineGradeAndRoom, normalizeGradeLevel } from '@/lib/studentSections';
import {
  Classroom,
  EMPTY_STUDENT_FORM,
  ImportRow,
  Student,
  StudentFormState,
  StudentsPageResponse,
} from './types';

interface UseStudentsOptions {
  initialClassrooms?: Classroom[];
  initialStudentsPage?: StudentsPageResponse | null;
}

export function useStudents({ initialClassrooms, initialStudentsPage }: UseStudentsOptions = {}) {
  const queryClient = useQueryClient();
  const { activeSemester } = useSemester();

  const [showForm, setShowForm] = useState(false);
  const [showImportForm, setShowImportForm] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);

  const [editing, setEditing] = useState<string | number | null>(null);
  const [search, setSearch] = useState('');
  const [filterClassroomId, setFilterClassroomId] = useState('');
  const [filterBranch, setFilterBranch] = useState('');
  const [filterGradeLevel, setFilterGradeLevel] = useState('');
  const [selectedStudents, setSelectedStudents] = useState<Array<string | number>>([]);
  const [bulkAssignClassroomId, setBulkAssignClassroomId] = useState('');
  const [bulkGradeLevel, setBulkGradeLevel] = useState('');
  const [bulkBranch, setBulkBranch] = useState('');

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(25);

  const [form, setForm] = useState<StudentFormState>(EMPTY_STUDENT_FORM);

  // Single student photo & emoji picker state
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [isCompressingSingle, setIsCompressingSingle] = useState(false);
  const singlePhotoInputRef = useRef<HTMLInputElement>(null);

  // Bulk Import states
  const [importData, setImportData] = useState<ImportRow[]>([]);
  const [importClassroomId, setImportClassroomId] = useState('');
  const [isMatchingPhotos, setIsMatchingPhotos] = useState(false);
  const bulkPhotoInputRef = useRef<HTMLInputElement>(null);
  const [exampleFormatTab, setExampleFormatTab] = useState<'split' | 'single'>('split');

  const deferredSearch = useDeferredValue(search);

  // Reset to page 1 and clear stale selection when filters change
  const prevFilterKey = `${deferredSearch}|${filterClassroomId}|${filterBranch}|${filterGradeLevel}`;
  const [lastFilterKey, setLastFilterKey] = useState(prevFilterKey);
  if (prevFilterKey !== lastFilterKey) {
    setLastFilterKey(prevFilterKey);
    setCurrentPage(1);
    if (selectedStudents.length > 0) {
      setSelectedStudents([]);
    }
  }

  const isDefaultInitialQuery =
    currentPage === 1 &&
    itemsPerPage === 25 &&
    !deferredSearch.trim() &&
    !filterClassroomId &&
    !filterBranch &&
    !filterGradeLevel;

  // ─── Query: Paginated Students ───
  const { data: studentsPageData, isLoading: loadingStudents } = useQuery<StudentsPageResponse>({
    queryKey: [
      'students',
      'paginated',
      currentPage,
      itemsPerPage,
      deferredSearch,
      filterClassroomId,
      filterBranch,
      filterGradeLevel,
    ],
    queryFn: async () => {
      const params: Record<string, string | number> = {
        page: currentPage,
        limit: itemsPerPage,
        include_avatar: 'true',
      };
      if (deferredSearch.trim()) params.search = deferredSearch.trim();
      if (filterClassroomId) params.classroom_id = filterClassroomId;
      if (filterBranch) params.branch = filterBranch;
      if (filterGradeLevel) params.grade_level = filterGradeLevel;

      const res = await api.get('/students', { params });
      return {
        data: res.data.data || [],
        meta: res.data.meta || { total: 0, page: currentPage, limit: itemsPerPage, total_pages: 0 },
      };
    },
    initialData: isDefaultInitialQuery && initialStudentsPage ? initialStudentsPage : undefined,
    placeholderData: keepPreviousData,
  });

  const paginatedStudents = useMemo(() => studentsPageData?.data || [], [studentsPageData?.data]);
  const totalFilteredStudents = studentsPageData?.meta?.total ?? 0;

  // ─── Query: Student Summary (branch/grade groupBy) ───
  const { data: studentSummary } = useQuery<{
    totalCount: number;
    groups: Array<{ branch: string | null; gradeLevel: string | null; count: number }>;
  }>({
    queryKey: ['students', 'summary'],
    queryFn: async () => {
      const res = await api.get('/students/summary');
      return res.data.data || { totalCount: 0, groups: [] };
    },
    staleTime: 60 * 1000,
  });

  const totalAllStudents = studentSummary?.totalCount ?? totalFilteredStudents;

  // ─── Query: Classrooms ───
  const matchedInitialClassrooms = matchInitialClassroomsForSemester(initialClassrooms, activeSemester?.id);
  const { data: classrooms = matchedInitialClassrooms || [], isLoading: loadingClassrooms } = useQuery<Classroom[]>({
    queryKey: ['classrooms', activeSemester?.id ?? 'active'],
    queryFn: async () => {
      const url = activeSemester?.id ? `/classrooms?semester_id=${activeSemester.id}` : '/classrooms';
      const res = await api.get(url);
      return res.data.data || [];
    },
    initialData: matchedInitialClassrooms,
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    if (!loadingClassrooms && filterClassroomId && !classrooms.some(c => String(c.id) === String(filterClassroomId))) {
      setFilterClassroomId('');
    }
  }, [loadingClassrooms, classrooms, filterClassroomId]);

  // ─── Query: Branches & Grade Levels ───
  const { data: branches = [] } = useQuery<string[]>({
    queryKey: ['student-branches'],
    queryFn: async () => {
      const res = await api.get('/students/branches');
      return res.data.data || [];
    },
  });

  const { data: gradeLevels = [] } = useQuery<string[]>({
    queryKey: ['student-grade-levels'],
    queryFn: async () => {
      const res = await api.get('/students/grade-levels');
      return res.data.data || [];
    },
  });

  const isLoading = loadingStudents || loadingClassrooms;

  const invalidateStudentRelatedQueries = (includeTaxonomy = true) => {
    queryClient.invalidateQueries({ queryKey: ['students'] });
    if (includeTaxonomy) {
      queryClient.invalidateQueries({ queryKey: ['student-branches'] });
      queryClient.invalidateQueries({ queryKey: ['student-grade-levels'] });
    }
    queryClient.invalidateQueries({ queryKey: ['classrooms'], refetchType: 'active' });
    queryClient.invalidateQueries({ queryKey: ['grades'], refetchType: 'active' });
    queryClient.invalidateQueries({ queryKey: ['scores-matrix-data'], refetchType: 'active' });
    queryClient.invalidateQueries({ queryKey: ['affective-students'], refetchType: 'active' });
    queryClient.invalidateQueries({ queryKey: ['attendance-data'], refetchType: 'active' });
    queryClient.invalidateQueries({ queryKey: ['dashboard'], refetchType: 'active' });
  };

  // ─── Mutations ───
  const saveMutation = useMutation({
    mutationFn: async (payload: StudentFormState) => {
      const formattedPayload = {
        name: payload.name.trim(),
        student_code: payload.student_code?.trim() || null,
        grade_level: payload.grade_level?.trim() || null,
        branch: payload.branch?.trim() || null,
        email: payload.email?.trim() || null,
        classroom_id: payload.classroom_id ? Number(payload.classroom_id) : null,
        avatar: payload.remove_avatar ? null : (payload.avatar || null),
        remove_avatar: payload.remove_avatar,
      };

      if (editing) {
        return api.put('/students/' + editing, formattedPayload);
      }
      return api.post('/students', formattedPayload);
    },
    onSuccess: () => {
      toast.success(editing ? 'อัปเดตข้อมูลนักเรียนเรียบร้อย' : 'เพิ่มนักเรียนเรียบร้อย');
      setShowForm(false);
      setEditing(null);
      setForm(EMPTY_STUDENT_FORM);
      invalidateStudentRelatedQueries();
    },
    onError: (err: { response?: { data?: { message?: string; errors?: Array<{ message: string }> } } }) => {
      const firstError = err.response?.data?.errors?.[0]?.message;
      toast.error(firstError || err.response?.data?.message || 'บันทึกไม่สำเร็จ');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string | number) => api.delete('/students/' + id),
    onSuccess: (res) => {
      toast.success(res.data?.message || 'ลบนักเรียนเรียบร้อยแล้ว');
      invalidateStudentRelatedQueries();
    },
    onError: (err: { response?: { data?: { message?: string } } }) => {
      toast.error(err.response?.data?.message || 'ลบไม่สำเร็จ');
    },
  });

  const bulkAssignMutation = useMutation({
    mutationFn: () => api.put('/students/bulk-classroom', {
      studentIds: selectedStudents,
      classroomId: bulkAssignClassroomId === 'null' ? null : bulkAssignClassroomId,
    }),
    onSuccess: () => {
      toast.success('ย้ายห้องเรียนเรียบร้อย');
      setSelectedStudents([]);
      invalidateStudentRelatedQueries(false);
    },
    onError: () => {
      toast.error('ย้ายห้องเรียนไม่สำเร็จ');
    },
  });

  const bulkMetaMutation = useMutation({
    mutationFn: (payload: { student_ids: number[]; grade_level?: string | null; branch?: string | null }) =>
      api.patch('/students', payload),
    onSuccess: (res) => {
      toast.success(res.data?.message || 'อัปเดตห้องย่อยและสาขาเรียบร้อย');
      setSelectedStudents([]);
      setBulkGradeLevel('');
      setBulkBranch('');
      invalidateStudentRelatedQueries();
    },
    onError: (err: { response?: { data?: { message?: string } } }) => {
      toast.error(err.response?.data?.message || 'อัปเดตห้องย่อย/สาขาไม่สำเร็จ');
    },
  });

  const bulkDeleteMutation = useMutation({
    mutationFn: () => api.delete(`/students?ids=${selectedStudents.join(',')}`),
    onSuccess: (res) => {
      toast.success(res.data?.message || 'ลบนักเรียนที่เลือกเรียบร้อยแล้ว');
      setSelectedStudents([]);
      invalidateStudentRelatedQueries();
    },
    onError: (err: { response?: { data?: { message?: string } } }) => {
      toast.error(err.response?.data?.message || 'ลบไม่สำเร็จ');
    },
  });

  const deleteAllMutation = useMutation({
    mutationFn: (classroomId?: string) => {
      const url = classroomId ? `/students?classroom_id=${classroomId}` : '/students?all=true';
      return api.delete(url);
    },
    onSuccess: (res) => {
      toast.success(res.data?.message || 'ลบนักเรียนเรียบร้อยแล้ว');
      setSelectedStudents([]);
      invalidateStudentRelatedQueries();
    },
    onError: (err: { response?: { data?: { message?: string } } }) => {
      toast.error(err.response?.data?.message || 'ลบไม่สำเร็จ');
    },
  });

  const importMutation = useMutation({
    mutationFn: async (payload: Array<ImportRow & { classroom_id: string | null }>) =>
      api.post('/students/bulk', { students: payload }),
    onSuccess: (res) => {
      toast.success(res.data.message || 'นำเข้านักเรียนสำเร็จ');
      setShowImportForm(false);
      setImportData([]);
      setImportClassroomId('');
      invalidateStudentRelatedQueries();
    },
    onError: (err: { response?: { data?: { message?: string } } }) => {
      toast.error(err.response?.data?.message || 'นำเข้าไม่สำเร็จ');
    },
  });

  const isMutating =
    saveMutation.isPending ||
    deleteMutation.isPending ||
    bulkAssignMutation.isPending ||
    bulkMetaMutation.isPending ||
    bulkDeleteMutation.isPending ||
    deleteAllMutation.isPending ||
    importMutation.isPending;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    saveMutation.mutate(form);
  };

  const handleSinglePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error('กรุณาเลือกไฟล์รูปภาพ (JPG, PNG, WebP)');
      return;
    }

    setIsCompressingSingle(true);
    try {
      const compressed = await compressImageFile(file, 160, 0.78);
      setForm(prev => ({ ...prev, avatar: compressed, remove_avatar: false }));
      toast.success('บีบอัดรูปภาพเรียบร้อย (~4KB)');
    } catch {
      toast.error('ไม่สามารถประมวลผลรูปภาพได้');
    } finally {
      setIsCompressingSingle(false);
      e.target.value = '';
    }
  };

  const handleBulkPhotosUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || importData.length === 0) return;

    setIsMatchingPhotos(true);
    try {
      const fileList = Array.from(files);
      const updated = [...importData];
      let matchedCount = 0;

      for (const file of fileList) {
        if (!file.type.startsWith('image/')) continue;
        const matchIdx = findMatchingStudentIndex(file.name, updated);
        if (matchIdx !== -1) {
          try {
            const compressed = await compressImageFile(file, 160, 0.78);
            updated[matchIdx] = { ...updated[matchIdx], avatar: compressed };
            matchedCount++;
          } catch (compressErr) {
            console.error('Failed to compress photo:', file.name, compressErr);
          }
        }
      }

      setImportData(updated);
      if (matchedCount > 0) {
        toast.success(`จับคู่และบีบอัดรูปภาพนักเรียนสำเร็จ ${matchedCount} คน (~4KB/รูป) 🎉`);
      } else {
        toast.error('ไม่พบชื่อไฟล์รูปที่ตรงกับรหัสนักเรียนหรือชื่อในรายการ');
      }
    } catch {
      toast.error('เกิดข้อผิดพลาดในการประมวลผลรูปภาพ');
    } finally {
      setIsMatchingPhotos(false);
      e.target.value = '';
    }
  };

  const handleEdit = async (s: Student) => {
    let avatar = s.avatar || '';
    if (avatar.startsWith('/api/students/')) {
      try {
        const res = await api.get('/students/' + s.id);
        avatar = res.data?.data?.avatar || '';
      } catch {
        avatar = '';
      }
    }
    setForm({
      name: s.name,
      student_code: s.student_code || '',
      grade_level: s.grade_level || '',
      branch: s.branch || '',
      email: s.email || '',
      classroom_id: s.classroom_id ? String(s.classroom_id) : '',
      avatar,
      remove_avatar: false,
    });
    setEditing(s.id);
    setShowEmojiPicker(false);
    setShowForm(true);
  };

  const handleDelete = (id: string | number) => {
    if (!window.confirm('ต้องการลบนักเรียนคนนี้หรือไม่?')) return;
    deleteMutation.mutate(id);
  };

  const handleToggleSelect = (id: string | number) => {
    setSelectedStudents(prev =>
      prev.includes(id) ? prev.filter(sid => sid !== id) : [...prev, id]
    );
  };

  const handleSelectAll = () => {
    if (paginatedStudents.length > 0 && paginatedStudents.every(s => selectedStudents.includes(s.id))) {
      setSelectedStudents([]);
    } else {
      setSelectedStudents(paginatedStudents.map(s => s.id));
    }
  };

  const handleBulkAssign = () => {
    if (!bulkAssignClassroomId) {
      toast.error('กรุณาเลือกห้องเรียนปลายทาง');
      return;
    }
    bulkAssignMutation.mutate();
  };

  const handleBulkMetaSave = () => {
    const trimmedGrade = normalizeGradeLevel(bulkGradeLevel);
    const trimmedBranch = bulkBranch.trim();

    if (!trimmedGrade && !trimmedBranch) {
      toast.error('กรุณากรอกระดับชั้น/ห้อง (เช่น ปวช.1/1) หรือสาขาที่ต้องการกำหนด');
      return;
    }

    const payload: { student_ids: number[]; grade_level?: string | null; branch?: string | null } = {
      student_ids: selectedStudents.map(Number).filter(n => !isNaN(n)),
    };
    if (trimmedGrade) payload.grade_level = trimmedGrade;
    if (trimmedBranch) payload.branch = trimmedBranch;

    bulkMetaMutation.mutate(payload);
  };

  const handleBulkDelete = () => {
    if (selectedStudents.length === 0) return;
    if (!window.confirm(`ยืนยันการลบนักเรียนที่เลือกทั้งหมด ${selectedStudents.length} คนหรือไม่? (ข้อมูลคะแนนและการประเมินของนักเรียนจะถูกลบไปด้วย)`)) return;
    bulkDeleteMutation.mutate();
  };

  const handleDeleteAll = () => {
    const isFiltered = !!filterClassroomId;
    const targetClassName = isFiltered
      ? classrooms.find(c => String(c.id) === String(filterClassroomId))?.name || 'ห้องเรียนที่เลือก'
      : 'ทั้งหมด';
    const msg = isFiltered
      ? `ยืนยันการลบนักเรียนทั้งหมดในห้องเรียน "${targetClassName}" ใช่หรือไม่? (ข้อมูลคะแนนและประวัติการประเมินของนักเรียนจะถูกลบไปด้วย)`
      : `ยืนยันการลบนักเรียนทั้งหมด (${totalAllStudents} คน) ใช่หรือไม่? การกระทำนี้ไม่สามารถย้อนกลับได้!`;

    if (!window.confirm(msg)) return;
    deleteAllMutation.mutate(isFiltered ? filterClassroomId : undefined);
  };

  const handleDownloadExcelTemplate = async () => {
    try {
      const XLSX = await import('xlsx');
      const headers = ['รหัสนักเรียน', 'คำนำหน้า', 'ชื่อ', 'นามสกุล', 'ระดับชั้น/ห้อง', 'สาขาวิชา', 'อีเมล'];
      const rows = [
        ['67209010001', 'นาย', 'สมชาย', 'ใจดี', 'ปวช.1/1', 'เทคโนโลยีสารสนเทศ', 'somchai.jai@example.com'],
        ['67209010002', 'นางสาว', 'สมหญิง', 'รักเรียน', 'ปวช.1/1', 'เทคโนโลยีสารสนเทศ', 'somying.rak@example.com'],
        ['67209010003', 'นาย', 'กิตติศักดิ์', 'พากเพียร', 'ปวช.1/2', 'ช่างอิเล็กทรอนิกส์', 'kittisak.pak@example.com'],
        ['67209010004', 'นางสาว', 'กมลวรรณ', 'สดใส', 'ปวช.1/2', 'ช่างอิเล็กทรอนิกส์', 'kamonwan.sod@example.com'],
        ['66309010005', 'นาย', 'ธนากร', 'มั่นคง', 'ปวส.1/1', 'เทคโนโลยีธุรกิจดิจิทัล', 'thanakorn.man@example.com'],
      ];

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
      ws['!cols'] = [
        { wch: 16 },
        { wch: 10 },
        { wch: 18 },
        { wch: 18 },
        { wch: 16 },
        { wch: 24 },
        { wch: 28 },
      ];
      XLSX.utils.book_append_sheet(wb, ws, 'รายชื่อนักเรียน');
      XLSX.writeFile(wb, 'เทมเพลต_รายชื่อนักเรียน.xlsx');
      toast.success('ดาวน์โหลดไฟล์ตัวอย่าง Excel สำเร็จ');
    } catch (err) {
      console.error('Download template error:', err);
      toast.error('ดาวน์โหลดไฟล์ตัวอย่าง Excel ไม่สำเร็จ');
    }
  };

  const handleDownloadCsvTemplate = () => {
    try {
      const headers = ['รหัสนักเรียน', 'คำนำหน้า', 'ชื่อ', 'นามสกุล', 'ระดับชั้น/ห้อง', 'สาขาวิชา', 'อีเมล'];
      const rows = [
        ['67209010001', 'นาย', 'สมชาย', 'ใจดี', 'ปวช.1/1', 'เทคโนโลยีสารสนเทศ', 'somchai.jai@example.com'],
        ['67209010002', 'นางสาว', 'สมหญิง', 'รักเรียน', 'ปวช.1/1', 'เทคโนโลยีสารสนเทศ', 'somying.rak@example.com'],
        ['67209010003', 'นาย', 'กิตติศักดิ์', 'พากเพียร', 'ปวช.1/2', 'ช่างอิเล็กทรอนิกส์', 'kittisak.pak@example.com'],
        ['67209010004', 'นางสาว', 'กมลวรรณ', 'สดใส', 'ปวช.1/2', 'ช่างอิเล็กทรอนิกส์', 'kamonwan.sod@example.com'],
        ['66309010005', 'นาย', 'ธนากร', 'มั่นคง', 'ปวส.1/1', 'เทคโนโลยีธุรกิจดิจิทัล', 'thanakorn.man@example.com'],
      ];

      const escapeCsv = (val: string | number) => {
        const str = String(val ?? '');
        if (str.includes(',') || str.includes('"') || str.includes('\n')) {
          return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
      };

      const csvContent = '\uFEFF' + [
        headers.map(escapeCsv).join(','),
        ...rows.map(r => r.map(escapeCsv).join(',')),
      ].join('\r\n');

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'เทมเพลต_รายชื่อนักเรียน.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success('ดาวน์โหลดไฟล์ตัวอย่าง CSV สำเร็จ');
    } catch (err) {
      console.error('Download CSV template error:', err);
      toast.error('ดาวน์โหลดไฟล์ตัวอย่าง CSV ไม่สำเร็จ');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error('ขนาดไฟล์เกินกำหนด (สูงสุดไม่เกิน 5MB)');
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const bstr = evt.target?.result;
        if (typeof bstr !== 'string') return;
        const XLSX = await import('xlsx');
        const wb = XLSX.read(bstr, { type: 'binary' });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const data = XLSX.utils.sheet_to_json<Record<string, string>>(ws);

        const mappedData = data.map((row: Record<string, string>) => {
          const prefix = row['คำนำหน้า'] || '';
          const firstName = row['ชื่อ'] || row['name'] || '';
          const lastName = row['นามสกุล'] || '';

          let fullName = row['ชื่อ-นามสกุล'] || '';
          if (!fullName && firstName) {
            fullName = `${prefix} ${firstName} ${lastName}`.trim().replace(/\s+/g, ' ');
          }

          const rawAvatar = row['รูปภาพ'] || row['รูปถ่าย'] || row['รูป'] || row['photo'] || row['image'] || row['avatar'] || row['picture'] || row['url'] || row['image_url'] || '';
          const rawGrade = row['ระดับชั้น/ห้อง'] || row['ระดับชั้น'] || row['ชั้น'] || row['grade_level'] || '';
          const rawRoom = row['ห้อง'] || row['กลุ่ม'] || row['กลุ่มเรียน'] || row['ห้องย่อย'] || row['ทับ'] || row['room'] || row['section'] || row['group'] || '';

          return {
            student_code: String(row['รหัสนักเรียน'] || row['รหัสนักศึกษา'] || row['student_code'] || ''),
            name: String(fullName),
            grade_level: combineGradeAndRoom(String(rawGrade), String(rawRoom)),
            branch: String(row['สาขา'] || row['สาขาวิชา'] || row['แผนก'] || row['แผนกวิชา'] || row['branch'] || row['department'] || '').trim(),
            email: String(row['อีเมล'] || row['email'] || ''),
            avatar: rawAvatar ? String(rawAvatar).trim() : null,
          };
        }).filter((item: { name: string }) => item.name);

        setImportData(mappedData);
      } catch {
        toast.error('ไม่สามารถอ่านไฟล์ได้ กรุณาตรวจสอบรูปแบบไฟล์');
      }
    };
    reader.readAsBinaryString(file);
    e.target.value = '';
  };

  const handleImportSubmit = () => {
    if (importData.length === 0) return;
    const payload = importData.map(d => ({
      ...d,
      classroom_id: importClassroomId || null,
    }));
    importMutation.mutate(payload);
  };

  const branchGroups = useMemo(() => {
    const groups = new Map<string, number>();
    for (const row of studentSummary?.groups || []) {
      const b = row.branch || 'ไม่ระบุสาขา';
      groups.set(b, (groups.get(b) || 0) + row.count);
    }
    return Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0], 'th'));
  }, [studentSummary]);

  const gradeLevelGroups = useMemo(() => {
    const groups = new Map<string, number>();
    for (const row of studentSummary?.groups || []) {
      if (filterBranch) {
        const matches = filterBranch === '__NONE__' ? !row.branch : (row.branch || '') === filterBranch;
        if (!matches) continue;
      }
      const g = row.gradeLevel || 'ไม่ระบุระดับ';
      groups.set(g, (groups.get(g) || 0) + row.count);
    }
    return Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0], 'th'));
  }, [studentSummary, filterBranch]);

  return {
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
    isSaving: saveMutation.isPending,
    isBulkAssigning: bulkAssignMutation.isPending,
    isBulkMetaSaving: bulkMetaMutation.isPending,
    isBulkDeleting: bulkDeleteMutation.isPending,
    isImporting: importMutation.isPending,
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
  };
}

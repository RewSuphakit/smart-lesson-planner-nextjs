'use client';

import { useCallback, useEffect, useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';
import toast from '@/lib/toast';
import {
  enqueueOfflineAttendance,
  enqueueBatchOfflineAttendance,
  dequeueOfflineAttendance,
} from '@/lib/offlineAttendance';
import { AttendanceRecord, AutoSaveStatus, Student, StudentSectionGroup } from './types';

interface UseAttendanceMutationsParams {
  selectedClass: string;
  date: string;
  autoSave: boolean;
  setAutoSaveStatus: (status: AutoSaveStatus) => void;
  students: Student[];
  sectionScopedStudents: Student[];
  filteredStudents: Student[];
  activeSectionGroup: StudentSectionGroup<Student> | null;
  hasMultipleSections: boolean;
  attendance: Record<string, string>;
  setAttendance: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  baselineAttendance: Record<string, string>;
  setCheckedAtMap: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  attendanceData?: {
    attendance: Record<string, string>;
    baselineAttendance?: Record<string, string>;
    checkedAtMap?: Record<string, string>;
  };
  attendanceRef: React.MutableRefObject<Record<string, string>>;
  pendingAutoSaveRef: React.MutableRefObject<Map<string, string>>;
  dirtyManualIdsRef: React.MutableRefObject<Set<string>>;
  matrixStartDate: string;
  matrixEndDate: string;
  matrixRecords: AttendanceRecord[];
  setMatrixEditingCell: (val: { studentId: string; date: string } | null) => void;
  historyStudent: Student | null;
}

export function useAttendanceMutations({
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
}: UseAttendanceMutationsParams) {
  const queryClient = useQueryClient();
  const autoSaveTimerRef = useRef<NodeJS.Timeout | null>(null);

  const flushPendingAutoSave = useCallback(async () => {
    if (pendingAutoSaveRef.current.size === 0 || !selectedClass || !date) return;

    const changes = new Map(pendingAutoSaveRef.current);
    pendingAutoSaveRef.current.clear();

    const recordsToSave: Array<{ student_id: number; classroom_id: number; date: string; status: string }> = [];
    const idsToDelete: string[] = [];

    for (const [studentId, status] of changes.entries()) {
      if (status === '') {
        idsToDelete.push(studentId);
      } else {
        recordsToSave.push({
          student_id: Number(studentId),
          classroom_id: Number(selectedClass),
          date,
          status,
        });
      }
    }

    setAutoSaveStatus('saving');

    try {
      const promises: Promise<unknown>[] = [];

      if (recordsToSave.length > 0) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          enqueueBatchOfflineAttendance(
            recordsToSave.map((r) => ({
              studentId: r.student_id,
              classroomId: r.classroom_id,
              date: r.date,
              status: r.status,
            }))
          );
        } else {
          promises.push(
            api.post('/attendance', { records: recordsToSave }).catch(() => {
              enqueueBatchOfflineAttendance(
                recordsToSave.map((r) => ({
                  studentId: r.student_id,
                  classroomId: r.classroom_id,
                  date: r.date,
                  status: r.status,
                }))
              );
            })
          );
        }
      }

      if (idsToDelete.length > 0) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          dequeueOfflineAttendance(idsToDelete.map((sId) => `${sId}_${selectedClass}_${date}`));
        } else {
          for (const sId of idsToDelete) {
            promises.push(
              api.delete(`/attendance?student_id=${sId}&classroom_id=${selectedClass}&date=${date}`).catch((err) => {
                console.warn('Failed to delete attendance record:', err);
              })
            );
          }
        }
      }

      await Promise.all(promises);

      const savedAtIso = new Date().toISOString();
      queryClient.setQueryData(['attendance-data', selectedClass, date], (old: unknown) => {
        if (!old || typeof old !== 'object') return old;
        const currentData = old as {
          attendance?: Record<string, string>;
          checkedAtMap?: Record<string, string>;
          [key: string]: unknown;
        };
        const updatedAttendance = { ...(currentData.attendance || {}) };
        const updatedCheckedAt = { ...(currentData.checkedAtMap || {}) };
        for (const [studentId, status] of changes.entries()) {
          if (status === '') {
            delete updatedAttendance[studentId];
            delete updatedCheckedAt[studentId];
          } else {
            updatedAttendance[studentId] = status;
            updatedCheckedAt[studentId] = savedAtIso;
          }
        }
        return {
          ...currentData,
          attendance: updatedAttendance,
          checkedAtMap: updatedCheckedAt,
        };
      });

      queryClient.invalidateQueries({
        predicate: (q) =>
          Array.isArray(q.queryKey) &&
          q.queryKey[0] === 'attendance-data' &&
          q.queryKey[1] === selectedClass &&
          q.queryKey[2] !== date,
      });
      queryClient.invalidateQueries({ queryKey: ['attendance-matrix', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['attendance-stats', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['attendance-all-class-for-scores', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['attendance-for-scores', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['affective-students', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['grades'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });

      setAutoSaveStatus('saved');
    } catch (err) {
      console.error('AutoSave batch error:', err);
      setAutoSaveStatus('error');
    }
  }, [selectedClass, date, queryClient, pendingAutoSaveRef, setAutoSaveStatus]);

  useEffect(() => {
    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
      }
      flushPendingAutoSave();
    };
  }, [flushPendingAutoSave]);

  const handleStatusChange = useCallback(
    (studentId: string, status: string) => {
      const nowIso = new Date().toISOString();
      const current = attendanceRef.current[studentId];
      const newStatus = current === status ? '' : status;
      attendanceRef.current = { ...attendanceRef.current, [studentId]: newStatus };

      setAttendance((prev) => ({ ...prev, [studentId]: newStatus }));
      setCheckedAtMap((prevTimes) => {
        const nextTimes = { ...prevTimes };
        if (newStatus === '') {
          delete nextTimes[studentId];
        } else {
          nextTimes[studentId] = nowIso;
        }
        return nextTimes;
      });

      if (autoSave) {
        pendingAutoSaveRef.current.set(studentId, newStatus);
        setAutoSaveStatus('saving');

        if (autoSaveTimerRef.current) {
          clearTimeout(autoSaveTimerRef.current);
        }
        autoSaveTimerRef.current = setTimeout(() => {
          flushPendingAutoSave();
        }, 400);
      } else {
        dirtyManualIdsRef.current.add(studentId);
      }
    },
    [
      autoSave,
      flushPendingAutoSave,
      attendanceRef,
      setAttendance,
      setCheckedAtMap,
      pendingAutoSaveRef,
      dirtyManualIdsRef,
      setAutoSaveStatus,
    ]
  );

  // ─── Manual Save Mutation ───
  const saveMutation = useMutation({
    mutationFn: async ({
      records,
      idsToDelete = [],
    }: {
      records: Array<{ student_id: number; classroom_id: number; date: string; status: string }>;
      idsToDelete?: string[];
    }) => {
      const ops: Promise<unknown>[] = [];
      if (records.length > 0) {
        ops.push(api.post('/attendance', { records }));
      }
      if (idsToDelete.length > 0) {
        ops.push(
          api.delete(`/attendance?classroom_id=${selectedClass}&date=${date}&student_ids=${idsToDelete.join(',')}`)
        );
      }
      return Promise.all(ops);
    },
    onSuccess: () => {
      dirtyManualIdsRef.current.clear();
      toast.success('บันทึกการเช็คชื่อเรียบร้อยแล้ว');
      queryClient.invalidateQueries({ queryKey: ['attendance-data', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['attendance-stats', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['attendance-matrix', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['attendance-all-class-for-scores', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['attendance-for-scores', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['affective-students', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['grades'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (_err, variables) => {
      if (variables.records.length > 0) {
        enqueueBatchOfflineAttendance(variables.records.map(r => ({
          studentId: r.student_id,
          classroomId: r.classroom_id,
          date: r.date,
          status: r.status,
        })));
      }
      if (variables.idsToDelete && variables.idsToDelete.length > 0) {
        dequeueOfflineAttendance(variables.idsToDelete.map(sId => `${sId}_${selectedClass}_${date}`));
      }
      toast.success('บันทึกข้อมูลการเช็คชื่อลงเครื่องแล้ว (จะซิงค์ขึ้นระบบเมื่อมีอินเทอร์เน็ต)', { icon: '💾' });
    },
  });

  const handleSave = () => {
    if (!selectedClass || sectionScopedStudents.length === 0) return;

    const idsToDelete = students
      .filter(s => Boolean(baselineAttendance[s.id]) && !attendance[s.id])
      .map(s => String(s.id));

    const uncheckedInScope = sectionScopedStudents.filter(s => !attendance[s.id]);
    if (activeSectionGroup) {
      if (uncheckedInScope.length > 0 && idsToDelete.length === 0) {
        toast.error(`กรุณาเช็คชื่อนักเรียนห้อง ${activeSectionGroup.label} ให้ครบทุกคนก่อนบันทึก (เหลืออีก ${uncheckedInScope.length} คน)`);
        return;
      }
    } else if (uncheckedInScope.length > 0 && idsToDelete.length === 0) {
      const checkedCount = sectionScopedStudents.length - uncheckedInScope.length;
      if (!hasMultipleSections || checkedCount === 0) {
        toast.error(`กรุณาเช็คชื่อนักเรียนให้ครบทุกคนก่อนบันทึก (เหลืออีก ${uncheckedInScope.length} คน)`);
        return;
      }
      if (!confirm(`ยังมีนักเรียนที่ไม่ได้เช็คชื่ออีก ${uncheckedInScope.length} คน (เช็คแล้ว ${checkedCount}/${sectionScopedStudents.length} คน)\n\nต้องการบันทึกเฉพาะรายชื่อที่เช็คแล้วหรือไม่?`)) {
        return;
      }
    }

    const records = students
      .filter(s => Boolean(attendance[s.id]))
      .map(s => ({
        student_id: Number(s.id),
        classroom_id: Number(selectedClass),
        date,
        status: attendance[s.id],
      }));

    if (records.length === 0 && idsToDelete.length === 0) return;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      if (records.length > 0) {
        enqueueBatchOfflineAttendance(records.map(r => ({
          studentId: r.student_id,
          classroomId: r.classroom_id,
          date: r.date,
          status: r.status,
        })));
      }
      if (idsToDelete.length > 0) {
        dequeueOfflineAttendance(idsToDelete.map(sId => `${sId}_${selectedClass}_${date}`));
      }
      toast.success('บันทึกข้อมูลการเช็คชื่อลงเครื่องเรียบร้อย (โหมดออฟไลน์) จะซิงค์เมื่อมีเน็ต', { icon: '💾' });
      return;
    }

    saveMutation.mutate({ records, idsToDelete });
  };

  // ─── Matrix Cell Update ───
  const matrixCellUpdateMutation = useMutation({
    mutationFn: async ({ studentId, dateStr, status }: { studentId: string; dateStr: string; status: string }) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        enqueueOfflineAttendance({
          studentId: Number(studentId),
          classroomId: Number(selectedClass),
          date: dateStr,
          status,
        });
        return { offline: true };
      }
      return api.post('/attendance', {
        records: [{
          student_id: Number(studentId),
          classroom_id: Number(selectedClass),
          date: dateStr,
          status,
        }],
      }).catch(() => {
        enqueueOfflineAttendance({
          studentId: Number(studentId),
          classroomId: Number(selectedClass),
          date: dateStr,
          status,
        });
        return { offline: true };
      });
    },
    onSuccess: (res: { offline?: boolean } | unknown) => {
      if ((res as { offline?: boolean })?.offline) {
        toast.success('บันทึกข้อมูลในเครื่องแล้ว (โหมดออฟไลน์)', { icon: '💾' });
      } else {
        toast.success('อัปเดตข้อมูลการเข้าเรียนเรียบร้อย');
        queryClient.invalidateQueries({ queryKey: ['attendance-matrix', selectedClass, matrixStartDate, matrixEndDate] });
        queryClient.invalidateQueries({ queryKey: ['attendance-data', selectedClass] });
        queryClient.invalidateQueries({ queryKey: ['attendance-stats', selectedClass] });
        queryClient.invalidateQueries({ queryKey: ['grades'] });
      }
    },
    onError: () => {
      toast.error('อัปเดตไม่สำเร็จ');
    },
  });

  const handleMatrixCellUpdate = (studentId: string, dateStr: string, status: string) => {
    setMatrixEditingCell(null);
    matrixCellUpdateMutation.mutate({ studentId, dateStr, status });
  };

  // ─── Matrix Cell Delete ───
  const matrixCellDeleteMutation = useMutation({
    mutationFn: async (recordId: string) => api.delete(`/attendance?id=${recordId}`),
    onSuccess: () => {
      toast.success('ลบข้อมูลการเข้าเรียนเรียบร้อย');
      queryClient.invalidateQueries({ queryKey: ['attendance-matrix', selectedClass, matrixStartDate, matrixEndDate] });
      queryClient.invalidateQueries({ queryKey: ['attendance-data', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['attendance-stats', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['grades'] });
    },
    onError: () => {
      toast.error('ลบข้อมูลไม่สำเร็จ');
    },
  });

  const handleMatrixCellDelete = (studentId: string, dateStr: string) => {
    setMatrixEditingCell(null);
    const record = matrixRecords.find(r =>
      String(r.student_id) === String(studentId) &&
      (r.date ? r.date.split('T')[0] === dateStr : false)
    );
    if (!record) return;
    matrixCellDeleteMutation.mutate(record.id);
  };

  // ─── Delete History Record ───
  const deleteHistoryMutation = useMutation({
    mutationFn: async (recordId: string) => api.delete(`/attendance?id=${recordId}`),
    onSuccess: () => {
      toast.success('ลบประวัติเรียบร้อยแล้ว');
      queryClient.invalidateQueries({ queryKey: ['attendance-history', selectedClass, historyStudent?.id] });
      queryClient.invalidateQueries({ queryKey: ['attendance-data', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['attendance-stats', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['attendance-matrix', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['grades'] });
    },
    onError: () => {
      toast.error('ลบประวัติไม่สำเร็จ');
    },
  });

  const handleDeleteHistory = (recordId: string) => {
    if (!confirm('ต้องการลบประวัติการเช็คชื่อนี้หรือไม่?')) return;
    deleteHistoryMutation.mutate(recordId);
  };

  // ─── Clear Daily Attendance ───
  const clearDataMutation = useMutation({
    mutationFn: async (params?: { studentIds?: string[]; sectionLabel?: string }) => {
      const idsQuery = params?.studentIds && params.studentIds.length > 0
        ? `&student_ids=${params.studentIds.join(',')}`
        : '';
      return api.delete(`/attendance?classroom_id=${selectedClass}&date=${date}${idsQuery}`);
    },
    onSuccess: (_res, params) => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
      }
      if (params?.studentIds && params.studentIds.length > 0) {
        const idSet = new Set(params.studentIds.map(String));
        idSet.forEach(id => {
          pendingAutoSaveRef.current.delete(id);
          dirtyManualIdsRef.current.delete(id);
        });
        setAttendance(prev => {
          const next = { ...prev };
          idSet.forEach(id => {
            delete next[id];
          });
          return next;
        });
        setCheckedAtMap(prev => {
          const next = { ...prev };
          idSet.forEach(id => {
            delete next[id];
          });
          return next;
        });
        toast.success(`ลบข้อมูลการเช็คชื่อห้อง ${params.sectionLabel || ''} ของวันที่เลือกเรียบร้อยแล้ว`);
      } else {
        pendingAutoSaveRef.current.clear();
        dirtyManualIdsRef.current.clear();
        setAttendance({});
        setCheckedAtMap({});
        toast.success('ลบข้อมูลการเช็คชื่อของวันที่เลือกเรียบร้อยแล้ว');
      }
      queryClient.invalidateQueries({ queryKey: ['attendance-data', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['attendance-stats', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['attendance-matrix', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['attendance-history', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['grades'] });
    },
    onError: () => {
      toast.error('ลบข้อมูลไม่สำเร็จ');
    },
  });

  const handleClearData = () => {
    if (!selectedClass || sectionScopedStudents.length === 0) return;

    const dateObj = new Date(date);
    const formattedDateForConfirm = dateObj.toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });

    if (activeSectionGroup) {
      if (!confirm(`⚠️ ยืนยันการลบข้อมูลเช็คชื่อเฉพาะห้องย่อย?\n\nคุณต้องการลบข้อมูลการเช็คชื่อของห้อง "${activeSectionGroup.label}" (${activeSectionGroup.students.length} คน)\nสำหรับวันที่ "${formattedDateForConfirm}" ใช่หรือไม่?\n\n(ข้อมูลของห้องย่อยอื่นในรายวิชานี้จะไม่ถูกลบ)`)) {
        return;
      }
      clearDataMutation.mutate({
        studentIds: activeSectionGroup.students.map(s => String(s.id)),
        sectionLabel: activeSectionGroup.label,
      });
      return;
    }

    if (!confirm(`⚠️ ยืนยันการลบข้อมูลเช็คชื่อ?\n\nคุณต้องการลบข้อมูลการเช็คชื่อของทุกคนในห้องนี้\nสำหรับวันที่ "${formattedDateForConfirm}" ใช่หรือไม่?\n\n(เหมาะสำหรับกรณีลงชื่อผิดวัน หรือต้องการเริ่มลงใหม่ของวันนี้)`)) {
      return;
    }
    clearDataMutation.mutate(undefined);
  };

  // ─── Mark All / Section Students ───
  const markAllMutation = useMutation({
    mutationFn: async ({ records }: { status?: string; records: Array<{ student_id: number; classroom_id: number; date: string; status: string }> }) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        enqueueBatchOfflineAttendance(records.map(r => ({
          studentId: r.student_id,
          classroomId: r.classroom_id,
          date: r.date,
          status: r.status,
        })));
        return { offline: true };
      }
      return api.post('/attendance', { records });
    },
    onMutate: () => {
      setAutoSaveStatus('saving');
    },
    onSuccess: () => {
      setAutoSaveStatus('saved');
      queryClient.invalidateQueries({ queryKey: ['attendance-data', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['attendance-stats', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['attendance-matrix', selectedClass] });
      queryClient.invalidateQueries({ queryKey: ['grades'] });
    },
    onError: (_err, variables) => {
      enqueueBatchOfflineAttendance(variables.records.map(r => ({
        studentId: r.student_id,
        classroomId: r.classroom_id,
        date: r.date,
        status: r.status,
      })));
      setAutoSaveStatus('saved');
    },
  });

  const handleMarkStudents = useCallback((targetStudents: Student[], status: string, scopeLabel?: string) => {
    if (targetStudents.length === 0) return;
    const nowIso = new Date().toISOString();
    targetStudents.forEach(student => {
      pendingAutoSaveRef.current.delete(student.id);
      if (!autoSave) {
        dirtyManualIdsRef.current.add(student.id);
      }
    });
    if (pendingAutoSaveRef.current.size === 0 && autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    setAttendance(prev => {
      const next = { ...prev };
      targetStudents.forEach(student => {
        next[student.id] = status;
      });
      attendanceRef.current = next;
      return next;
    });
    setCheckedAtMap(prev => {
      const next = { ...prev };
      targetStudents.forEach(student => {
        next[student.id] = nowIso;
      });
      return next;
    });
    const statusText = status === 'present' ? 'มาเรียน' : status === 'absent' ? 'ขาด' : status === 'late' ? 'สาย' : 'ลา';
    toast.success(`เลือก "${statusText}" ให้กับ${scopeLabel ? `ห้อง ${scopeLabel}` : 'รายชื่อที่แสดงอยู่'} (${targetStudents.length} คน)`);

    if (autoSave) {
      const records = targetStudents.map(student => ({
        student_id: Number(student.id),
        classroom_id: Number(selectedClass),
        date,
        status,
      }));
      markAllMutation.mutate({ status, records });
    }
  }, [autoSave, selectedClass, date, markAllMutation, pendingAutoSaveRef, dirtyManualIdsRef, setAttendance, setCheckedAtMap, attendanceRef]);

  const handleMarkAll = (status: string) => {
    handleMarkStudents(filteredStudents, status, activeSectionGroup?.label);
  };

  const handleResetDraft = () => {
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    pendingAutoSaveRef.current.clear();
    dirtyManualIdsRef.current.clear();
    if (attendanceData) {
      const baseAtt = attendanceData.baselineAttendance || attendanceData.attendance;
      attendanceRef.current = { ...baseAtt };
      setAttendance({ ...baseAtt });
      setCheckedAtMap(attendanceData.checkedAtMap || {});
    }
    toast.success('คืนค่าการกรอกข้อมูลแล้ว');
  };

  const saving = saveMutation.isPending || clearDataMutation.isPending || markAllMutation.isPending;

  return {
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
  };
}

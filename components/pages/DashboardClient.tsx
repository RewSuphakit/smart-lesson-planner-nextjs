'use client';

import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { useSemester } from '@/context/SemesterContext';
import api from '@/services/api';
import {
  DashboardData,
  HeroBanner,
  MetricBentoGrid,
  TodayScheduleWidget,
  ActionCenterWidget,
  QuickActionsWidget,
  DashboardSkeleton,
} from './dashboard/index';

export default function DashboardClient({
  initialData = null,
}: {
  initialData?: DashboardData | null;
}) {
  const { user } = useAuth();
  const { activeSemester } = useSemester();
  const isInitialSemesterMatch =
    !activeSemester ||
    !initialData?.activeSemester ||
    activeSemester.id === initialData.activeSemester.id;

  const { data = isInitialSemesterMatch ? initialData : null, isLoading } = useQuery<DashboardData | null>({
    queryKey: ['dashboard', activeSemester?.id ?? 'default'],
    queryFn: async () => {
      const res = await api.get('/dashboard');
      return res.data.data;
    },
    initialData: isInitialSemesterMatch ? (initialData ?? undefined) : undefined,
    staleTime: 1000 * 60,
  });
  const loading = isLoading && !data;

  const [exporting, setExporting] = useState(false);
  const [riskFilter, setRiskFilter] = useState<'all' | 'attendance_f' | 'attendance_warning'>('all');
  const [searchRisk, setSearchRisk] = useState('');

  const exportAllData = async () => {
    setExporting(true);
    try {
      const res = await api.get('/export');
      const exportData = res.data.data;

      const toCSV = (rows: Record<string, unknown>[]) => {
        if (!rows || rows.length === 0) return '';
        const headers = Object.keys(rows[0]);
        const bom = '\uFEFF';
        const lines = [headers.join(',')];
        for (const row of rows) {
          lines.push(headers.map(h => {
            const val = String(row[h] ?? '').replace(/"/g, '""');
            return `"${val}"`;
          }).join(','));
        }
        return bom + lines.join('\n');
      };

      const { buildZipBlob } = await import('@/lib/zip');
      const zipEntries: Array<{ name: string; content: string }> = [];

      if (exportData.classrooms?.length) zipEntries.push({ name: 'classrooms.csv', content: toCSV(exportData.classrooms) });
      if (exportData.students?.length) zipEntries.push({ name: 'students.csv', content: toCSV(exportData.students) });
      if (exportData.attendance?.length) zipEntries.push({ name: 'attendance.csv', content: toCSV(exportData.attendance) });
      if (exportData.scores?.length) zipEntries.push({ name: 'scores.csv', content: toCSV(exportData.scores) });
      if (exportData.schedules?.length) zipEntries.push({ name: 'schedules.csv', content: toCSV(exportData.schedules) });
      if (exportData.timetable?.length) zipEntries.push({ name: 'timetable.csv', content: toCSV(exportData.timetable) });

      const summary = `ระบบวางแผนการสอนอัจฉริยะ (Smart Lesson Planner)\nExported: ${exportData.exported_at}\n\n` +
        Object.entries(exportData.total_counts || {}).map(([k, v]) => `${k}: ${v}`).join('\n');
      zipEntries.push({ name: 'summary.txt', content: summary });

      const blob = await buildZipBlob(zipEntries);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `smart-lesson-planner-backup-${new Date().toISOString().split('T')[0]}.zip`;
      a.click();
      URL.revokeObjectURL(url);

      const { toast } = await import('@/lib/toast');
      const totalItems = Object.values((exportData.total_counts || {}) as Record<string, unknown>).reduce<number>(
        (sum, val) => sum + Number(val),
        0
      );
      toast.success(`สำรองข้อมูลสำเร็จ! รวม ${totalItems} รายการ`);
    } catch (err) {
      console.error('Export failed:', err);
      const { toast } = await import('@/lib/toast');
      toast.error('สำรองข้อมูลไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setExporting(false);
    }
  };

  const filteredRiskStudents = useMemo(() => {
    if (!data?.atRiskStudents) return [];
    return data.atRiskStudents.filter(student => {
      const matchType = riskFilter === 'all' || student.type === riskFilter;
      const matchSearch = searchRisk.trim() === '' ||
        student.student_name.toLowerCase().includes(searchRisk.toLowerCase()) ||
        student.classroom_name.toLowerCase().includes(searchRisk.toLowerCase()) ||
        (student.student_code && student.student_code.toLowerCase().includes(searchRisk.toLowerCase()));
      return matchType && matchSearch;
    });
  }, [data?.atRiskStudents, riskFilter, searchRisk]);

  if (loading) {
    return <DashboardSkeleton />;
  }

  const isSemesterEnded = Boolean(data?.isSemesterEnded);
  const todayClassesCount = data?.todayStats?.totalClasses || data?.todaySchedule?.length || 0;
  const checkedClassesCount = data?.todayStats?.checkedClasses || 0;
  const totalWeeklyHours = data?.todayStats?.totalWeeklyHours || 0;
  const pendingTasksCount = data?.pendingTasks?.length || 0;
  const atRiskCount = data?.atRiskStudents?.length || 0;
  const fRiskCount = data?.atRiskStudents?.filter(s => s.type === 'attendance_f').length || 0;
  const warningRiskCount = data?.atRiskStudents?.filter(s => s.type === 'attendance_warning').length || 0;
  const attendanceRate = data?.todayStats?.todayAttendanceRate ?? null;
  const attendancePercent = todayClassesCount > 0
    ? Math.round((checkedClassesCount / todayClassesCount) * 100)
    : 100;

  return (
    <div className="space-y-7 pb-10">
      <HeroBanner
        userName={user?.name}
        activeSemester={data?.activeSemester}
        isSemesterEnded={isSemesterEnded}
        todayClassesCount={todayClassesCount}
        pendingTasksCount={pendingTasksCount}
        atRiskCount={atRiskCount}
        attendanceRate={attendanceRate}
        exporting={exporting}
        onExportAllData={exportAllData}
      />

      <MetricBentoGrid
        totalClassrooms={data?.totalClassrooms || 0}
        totalStudents={data?.totalStudents || 0}
        isSemesterEnded={isSemesterEnded}
        todayClassesCount={todayClassesCount}
        checkedClassesCount={checkedClassesCount}
        totalWeeklyHours={totalWeeklyHours}
        attendancePercent={attendancePercent}
      />

      <TodayScheduleWidget
        todaySchedule={data?.todaySchedule}
        todayClassesCount={todayClassesCount}
        isSemesterEnded={isSemesterEnded}
      />

      <ActionCenterWidget
        pendingTasks={data?.pendingTasks}
        pendingTasksCount={pendingTasksCount}
        isSemesterEnded={isSemesterEnded}
        atRiskCount={atRiskCount}
        fRiskCount={fRiskCount}
        warningRiskCount={warningRiskCount}
        filteredRiskStudents={filteredRiskStudents}
        riskFilter={riskFilter}
        setRiskFilter={setRiskFilter}
        searchRisk={searchRisk}
        setSearchRisk={setSearchRisk}
      />

      <QuickActionsWidget />
    </div>
  );
}

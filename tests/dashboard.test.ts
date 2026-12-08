import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockPrisma, mockCache } = vi.hoisted(() => {
  const mockCache = new Map<string, unknown>();
  const mockPrisma = {
    classroom: {
      findMany: vi.fn(),
    },
    weeklySchedule: {
      findMany: vi.fn(),
      aggregate: vi.fn(),
    },
    student: {
      count: vi.fn(),
      findMany: vi.fn(),
    },
    attendance: {
      groupBy: vi.fn(),
    },
    semester: {
      findFirst: vi.fn(),
    },
  };
  return { mockPrisma, mockCache };
});

vi.mock('@/lib/prisma', () => ({
  default: mockPrisma,
  withDbRetry: vi.fn(async <T>(fn: () => Promise<T>) => fn()),
}));

vi.mock('@/lib/cache', () => ({
  getOrSetCache: vi.fn(async (key: string, _ttl: number, fn: () => Promise<unknown>) => {
    if (mockCache.has(key)) return mockCache.get(key);
    const result = await fn();
    if (result !== null && result !== undefined) {
      mockCache.set(key, result);
    }
    return result;
  }),
  invalidateCache: vi.fn(),
  userCacheKey: vi.fn((userId: number, ...parts: unknown[]) => `u:${userId}:${parts.join(':')}`),
}));

import { fetchDashboardData } from '@/lib/dashboard';

describe('fetchDashboardData', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCache.clear();
  });

  it('consolidates weekly hours & student counts without aggregate or redundant count queries when active semester exists', async () => {
    const nowUtc = new Date();
    const nowThai = new Date(nowUtc.getTime() + 7 * 60 * 60 * 1000);
    const todayDayOfWeek = (nowThai.getUTCDay() + 6) % 7;
    const otherDayOfWeek = (todayDayOfWeek + 1) % 7;

    mockPrisma.semester.findFirst.mockResolvedValue({
      id: 10,
      userId: 1,
      name: '1/2569',
      termNumber: 1,
      academicYear: '2569',
      startDate: null,
      endDate: null,
      isActive: true,
      curriculumType: 'pvch',
      totalWeeks: 18,
    });

    mockPrisma.classroom.findMany.mockResolvedValue([
      {
        id: 101,
        name: 'ปวช.1/1',
        lateToAbsentRatio: 3,
        leaveToAbsentRatio: 2,
        totalClasses: 40,
        minAttendancePercent: 80,
        semesterStartDate: null,
        totalWeeks: 18,
        curriculumType: 'pvch',
      },
    ]);

    mockPrisma.weeklySchedule.findMany.mockResolvedValue([
      {
        id: 1,
        dayOfWeek: todayDayOfWeek,
        startPeriod: 1,
        endPeriod: 2,
        startTime: null,
        endTime: null,
        subjectCode: 'CS101',
        subjectName: 'เขียนโปรแกรม',
        room: '401',
        groupName: 'ปวช.1/1',
        hours: 2,
        entryType: 'lecture',
        color: '#6366f1',
        classroomId: 101,
        classroom: { id: 101, name: 'ปวช.1/1' },
      },
      {
        id: 2,
        dayOfWeek: otherDayOfWeek,
        startPeriod: 3,
        endPeriod: 5,
        startTime: null,
        endTime: null,
        subjectCode: 'CS102',
        subjectName: 'ฐานข้อมูล',
        room: '402',
        groupName: 'ปวช.1/1',
        hours: 3,
        entryType: 'lab',
        color: '#10b981',
        classroomId: 101,
        classroom: { id: 101, name: 'ปวช.1/1' },
      },
    ]);

    mockPrisma.student.findMany.mockResolvedValue([
      { id: 1001, name: 'สมชาย', studentCode: '6701', classroomId: 101 },
      { id: 1002, name: 'สมหญิง', studentCode: '6702', classroomId: 101 },
    ]);

    mockPrisma.attendance.groupBy
      // 1. calculateAtRiskStudentsWithCount (absent/late/leave)
      .mockResolvedValueOnce([
        { studentId: 1001, classroomId: 101, status: 'absent', _count: 7 },
      ])
      // 2. today classroom attendance counts
      .mockResolvedValueOnce([{ classroomId: 101, _count: 2 }])
      // 3. today overall attendance breakdown
      .mockResolvedValueOnce([
        { status: 'present', _count: 1 },
        { status: 'late', _count: 1 },
      ]);

    const result = await fetchDashboardData(1);

    expect(mockPrisma.weeklySchedule.aggregate).not.toHaveBeenCalled();
    expect(mockPrisma.student.count).not.toHaveBeenCalled();
    expect(result.totalClassrooms).toBe(1);
    expect(result.totalStudents).toBe(2);
    expect(result.todayStats.totalWeeklyHours).toBe(5);
    expect(result.todayStats.totalClasses).toBe(1);
    expect(result.todayStats.checkedClasses).toBe(1);
    expect(result.todayStats.todayAttendanceRate).toBe(50);
    expect(result.atRiskStudents).toHaveLength(1);
    expect(result.atRiskStudents[0].student_id).toBe(1001);
  });
});

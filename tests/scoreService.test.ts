import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockPrisma, mockCache } = vi.hoisted(() => {
  const mockCache = new Map<string, unknown>();
  const mockPrisma = {
    classroom: {
      findFirst: vi.fn(),
    },
    student: {
      findMany: vi.fn(),
    },
    scoreStructure: {
      findMany: vi.fn(),
      upsert: vi.fn((args) => args),
      deleteMany: vi.fn((args) => args),
    },
    studentScore: {
      findMany: vi.fn(),
      createMany: vi.fn(),
      update: vi.fn(),
    },
    attendance: {
      groupBy: vi.fn(),
    },
    $transaction: vi.fn(async (arg: unknown) => {
      if (typeof arg === 'function') {
        return (arg as (tx: unknown) => Promise<unknown>)(mockPrisma);
      }
      return arg;
    }),
  };
  return { mockPrisma, mockCache };
});

vi.mock('@/lib/prisma', () => ({
  default: mockPrisma,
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
  invalidateCache: vi.fn((keyPrefix: string) => {
    for (const key of Array.from(mockCache.keys())) {
      if (key.startsWith(keyPrefix)) {
        mockCache.delete(key);
      }
    }
  }),
  userCacheKey: (...parts: (string | number)[]) => parts.join(':'),
}));

import {
  getScoreMatrix,
  saveScoreStructures,
  saveLessonScores,
  saveBulkScores,
} from '@/lib/scoreService';

describe('scoreService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCache.clear();
  });

  describe('getScoreMatrix', () => {
    it('returns null when classroom is not owned by user', async () => {
      mockPrisma.classroom.findFirst.mockResolvedValueOnce(null);
      const res = await getScoreMatrix(1, 99);
      expect(res).toBeNull();
    });

    it('computes affective scores with late/absent deductions and returns matrix payload', async () => {
      mockPrisma.classroom.findFirst.mockResolvedValueOnce({
        id: 2,
        userId: 1,
        name: 'วิชาเขียนโปรแกรม',
        assignmentWeight: 20,
        postTestWeight: 30,
        affectiveWeight: 20,
        midtermWeight: 10,
        finalWeight: 20,
        lateDeductionScore: 1,
        absentDeductionScore: 2,
      });

      mockPrisma.student.findMany.mockResolvedValueOnce([
        {
          id: 10,
          studentCode: '65001',
          name: 'สมชาย',
          gradeLevel: 'ปวช.1/1',
          branch: 'คอมพิวเตอร์',
          classroomId: 2,
          midtermScore: 10,
          finalScore: 20,
          examStatus: 'normal',
          affectiveScore: null, // defaults to maxWeight (20) minus deductions
        },
      ]);
      mockPrisma.scoreStructure.findMany.mockResolvedValueOnce([
        {
          id: 1,
          classroomId: 2,
          lessonNumber: 1,
          lessonName: 'บทที่ 1',
          maxAssignmentScore: 10,
          maxPostTestScore: 10,
          hours: 2,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ]);
      mockPrisma.studentScore.findMany.mockResolvedValueOnce([
        {
          id: 50,
          studentId: 10,
          classroomId: 2,
          lessonNumber: 1,
          assignmentScore: 8,
          postTestScore: 9,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ]);
      // 1 absent (-2) + 2 lates (-2) = -4 from 20 -> 16
      mockPrisma.attendance.groupBy.mockResolvedValueOnce([
        { studentId: 10, status: 'absent', _count: 1 },
        { studentId: 10, status: 'late', _count: 2 },
      ]);

      const matrix = await getScoreMatrix(1, 2);
      expect(matrix).not.toBeNull();
      expect(matrix!.students[0].affective_score).toBe(16);
      expect(matrix!.structures[0].lesson_number).toBe(1);
      expect(matrix!.scores[0]).toMatchObject({
        student_id: 10,
        lesson_number: 1,
        assignment_score: 8,
        post_test_score: 9,
      });
    });
  });

  describe('saveScoreStructures', () => {
    it('upserts structures and prunes trailing lessons when sequence 1..N is complete', async () => {
      mockPrisma.classroom.findFirst.mockResolvedValueOnce({ id: 2, userId: 1 });

      const res = await saveScoreStructures(1, 2, [
        { lesson_number: 1, lesson_name: 'W1', max_assignment_score: 10, max_post_test_score: 10, hours: 2 },
        { lesson_number: 2, lesson_name: 'W2', max_assignment_score: 15, max_post_test_score: 5, hours: 2 },
      ]);

      expect(res).toEqual({ success: true, data: { message: 'Structure saved successfully' } });
      expect(mockPrisma.scoreStructure.upsert).toHaveBeenCalledTimes(2);
      expect(mockPrisma.scoreStructure.deleteMany).toHaveBeenCalledWith({
        where: { classroomId: 2, lessonNumber: { gt: 2 } },
      });
      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    });
  });

  describe('saveLessonScores', () => {
    it('isolates owned students, creates missing rows, updates changed cells, and skips unchanged cells', async () => {
      mockPrisma.classroom.findFirst.mockResolvedValueOnce({ id: 2, userId: 1 });
      // Only students 10 and 11 belong to classroom 2; student 999 is unauthorized
      mockPrisma.student.findMany.mockResolvedValueOnce([{ id: 10 }, { id: 11 }]);
      mockPrisma.studentScore.findMany.mockResolvedValueOnce([
        { id: 500, studentId: 10, assignmentScore: 8, postTestScore: 7 },
      ]);

      const res = await saveLessonScores(1, 2, 1, [
        { student_id: 10, assignment_score: 8, post_test_score: 9 }, // postTest changed (7 -> 9)
        { student_id: 11, assignment_score: 10, post_test_score: 10 }, // new row
        { student_id: 999, assignment_score: 10, post_test_score: 10 }, // unauthorized -> ignored
      ]);

      expect(res).toEqual({
        success: true,
        data: { message: 'Scores saved successfully', updatedCount: 2 },
      });
      expect(mockPrisma.studentScore.createMany).toHaveBeenCalledWith({
        data: [
          {
            studentId: 11,
            classroomId: 2,
            lessonNumber: 1,
            assignmentScore: 10,
            postTestScore: 10,
          },
        ],
        skipDuplicates: true,
      });
      expect(mockPrisma.studentScore.update).toHaveBeenCalledWith({
        where: { id: 500 },
        data: { postTestScore: 9 },
      });
    });
  });

  describe('saveBulkScores', () => {
    it('deduplicates repeated entries and performs batched transaction diff writes', async () => {
      mockPrisma.classroom.findFirst.mockResolvedValueOnce({ id: 2, userId: 1 });
      mockPrisma.student.findMany.mockResolvedValueOnce([{ id: 10 }]);
      mockPrisma.studentScore.findMany.mockResolvedValueOnce([
        { id: 700, studentId: 10, lessonNumber: 1, assignmentScore: 5, postTestScore: 5 },
      ]);

      const res = await saveBulkScores(1, 2, [
        { student_id: 10, lesson_number: 1, assignment_score: 6, post_test_score: 5 },
        { student_id: 10, lesson_number: 1, assignment_score: 9, post_test_score: 5 }, // overrides earlier in payload
        { student_id: 10, lesson_number: 2, assignment_score: 10, post_test_score: 8 },
      ]);

      expect(res).toEqual({
        success: true,
        data: { message: 'Bulk scores saved successfully', updatedCount: 2 },
      });
      expect(mockPrisma.studentScore.update).toHaveBeenCalledWith({
        where: { id: 700 },
        data: { assignmentScore: 9 },
      });
      expect(mockPrisma.studentScore.createMany).toHaveBeenCalledWith({
        data: [
          {
            studentId: 10,
            classroomId: 2,
            lessonNumber: 2,
            assignmentScore: 10,
            postTestScore: 8,
          },
        ],
        skipDuplicates: true,
      });
    });
  });
});

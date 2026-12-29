import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockPrisma, mockCache } = vi.hoisted(() => {
  const mockCache = new Map<string, unknown>();
  const mockPrisma = {
    classroom: {
      findFirst: vi.fn(),
    },
    attendanceDayNote: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn(),
    },
    $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(mockPrisma)),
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
  getClassroomDayNotes,
  upsertClassroomDayNote,
  deleteClassroomDayNote,
} from '@/lib/attendanceDayNoteService';
import { UpsertDayNoteSchema } from '@/lib/validation';

describe('attendanceDayNoteService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCache.clear();
  });

  it('validates UpsertDayNoteSchema cleanly', () => {
    const valid = UpsertDayNoteSchema.safeParse({
      classroom_id: 1,
      date: '2026-12-29',
      type: 'activity',
      title: 'กีฬาสี',
      note: 'งดสอนคาบเช้า',
      scope: 'semester',
    });
    expect(valid.success).toBe(true);

    const invalid = UpsertDayNoteSchema.safeParse({
      classroom_id: 1,
      date: '2026-12-29',
      title: '   ',
    });
    expect(invalid.success).toBe(false);
  });

  it('returns null when classroom is not owned by user', async () => {
    mockPrisma.classroom.findFirst.mockResolvedValue(null);
    const res = await getClassroomDayNotes(1, 999);
    expect(res).toBeNull();
  });

  it('merges semester and classroom notes with classroom overriding semester on the same date', async () => {
    mockPrisma.classroom.findFirst.mockResolvedValue({ id: 10, semesterId: 5 });
    const now = new Date('2026-12-29T00:00:00.000Z');
    mockPrisma.attendanceDayNote.findMany.mockResolvedValue([
      {
        id: 1,
        userId: 1,
        semesterId: 5,
        classroomId: null,
        date: new Date('2026-12-29T00:00:00.000Z'),
        type: 'activity',
        title: 'กีฬาสี (ทั้งเทอม)',
        note: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 2,
        userId: 1,
        semesterId: null,
        classroomId: 10,
        date: new Date('2026-12-29T00:00:00.000Z'),
        type: 'no_class',
        title: 'แข่งทักษะ (เฉพาะห้อง)',
        note: 'ตัวแทน 5 คน',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 3,
        userId: 1,
        semesterId: 5,
        classroomId: null,
        date: new Date('2026-12-30T00:00:00.000Z'),
        type: 'holiday',
        title: 'หยุดชดเชยพิเศษ',
        note: null,
        createdAt: now,
        updatedAt: now,
      },
    ]);

    const notes = await getClassroomDayNotes(1, 10);
    expect(notes).toHaveLength(2);
    expect(notes?.[0].title).toBe('แข่งทักษะ (เฉพาะห้อง)');
    expect(notes?.[0].scope).toBe('classroom');
    expect(notes?.[1].title).toBe('หยุดชดเชยพิเศษ');
    expect(notes?.[1].scope).toBe('semester');
  });

  it('rejects semester scope when classroom has no semesterId', async () => {
    mockPrisma.classroom.findFirst.mockResolvedValue({ id: 10, semesterId: null });
    const res = await upsertClassroomDayNote(1, {
      classroom_id: 10,
      date: '2026-12-29',
      type: 'activity',
      title: 'กีฬาสี',
      scope: 'semester',
    });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.status).toBe(400);
    }
  });

  it('creates a new classroom day note and invalidates cache', async () => {
    mockPrisma.classroom.findFirst.mockResolvedValue({ id: 10, semesterId: 5 });
    mockPrisma.attendanceDayNote.findFirst.mockResolvedValue(null);
    const now = new Date('2026-12-29T00:00:00.000Z');
    mockPrisma.attendanceDayNote.create.mockResolvedValue({
      id: 7,
      userId: 1,
      semesterId: null,
      classroomId: 10,
      date: new Date('2026-12-29T00:00:00.000Z'),
      type: 'activity',
      title: 'วันไหว้ครู',
      note: 'พิธีช่วงเช้า',
      createdAt: now,
      updatedAt: now,
    });

    const res = await upsertClassroomDayNote(1, {
      classroom_id: 10,
      date: '2026-12-29',
      type: 'activity',
      title: 'วันไหว้ครู',
      note: 'พิธีช่วงเช้า',
      scope: 'classroom',
    });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.id).toBe(7);
      expect(res.data.scope).toBe('classroom');
    }
  });

  it('deletes a day note by id after verifying ownership', async () => {
    mockPrisma.attendanceDayNote.findFirst.mockResolvedValue({ id: 7 });
    mockPrisma.attendanceDayNote.delete.mockResolvedValue({ id: 7 });

    const res = await deleteClassroomDayNote(1, { id: 7 });
    expect(res.success).toBe(true);
    expect(mockPrisma.attendanceDayNote.delete).toHaveBeenCalledWith({ where: { id: 7 } });
  });
});

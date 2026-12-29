import prisma from '@/lib/prisma';
import { DayNoteType } from '@prisma/client';
import { normalizeAttendanceDate } from '@/lib/formatters';
import { getOrSetCache, invalidateCache, userCacheKey } from '@/lib/cache';

export type DayNoteScope = 'classroom' | 'semester';

export interface FormattedDayNote {
  id: number;
  user_id: number;
  semester_id: number | null;
  classroom_id: number | null;
  scope: DayNoteScope;
  date: string;
  type: DayNoteType;
  title: string;
  note: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface UpsertDayNoteInput {
  classroom_id: number;
  date: string;
  type: DayNoteType;
  title: string;
  note?: string | null;
  scope: DayNoteScope;
}

export type DayNoteServiceResult<T = void> =
  | ({ success: true } & (T extends void ? object : { data: T }))
  | { success: false; status: number; message: string };

export function invalidateDayNoteCaches(userId: number): void {
  invalidateCache(userCacheKey(userId, 'day-notes'));
}

export function formatDayNoteRecord(record: {
  id: number;
  userId: number;
  semesterId: number | null;
  classroomId: number | null;
  date: Date;
  type: DayNoteType;
  title: string;
  note: string | null;
  createdAt: Date;
  updatedAt: Date;
}): FormattedDayNote {
  return {
    id: record.id,
    user_id: record.userId,
    semester_id: record.semesterId,
    classroom_id: record.classroomId,
    scope: record.classroomId ? 'classroom' : 'semester',
    date: record.date.toISOString().split('T')[0],
    type: record.type,
    title: record.title,
    note: record.note,
    created_at: record.createdAt,
    updated_at: record.updatedAt,
  };
}

/**
 * Resolve classroom-scoped and semester-scoped day notes for a classroom.
 * When both exist on the same date, the classroom-specific note takes precedence.
 */
export async function getClassroomDayNotes(
  userId: number,
  classroomId: number | string,
  startDate?: string,
  endDate?: string
): Promise<FormattedDayNote[] | null> {
  const numericClassroomId = Number(classroomId);
  if (isNaN(numericClassroomId) || numericClassroomId <= 0) return null;

  const classroom = await prisma.classroom.findFirst({
    where: { id: numericClassroomId, userId },
    select: { id: true, semesterId: true },
  });
  if (!classroom) return null;

  const cacheKey = userCacheKey(
    userId,
    'day-notes',
    numericClassroomId,
    classroom.semesterId ?? 'none',
    startDate || 'all',
    endDate || 'all'
  );

  return await getOrSetCache(cacheKey, 45, async () => {
    const dateFilter: { gte?: Date; lte?: Date } = {};
    if (startDate) dateFilter.gte = normalizeAttendanceDate(startDate);
    if (endDate) dateFilter.lte = normalizeAttendanceDate(endDate);

    const scopeFilters: Array<Record<string, unknown>> = [{ classroomId: numericClassroomId }];
    if (classroom.semesterId) {
      scopeFilters.push({ semesterId: classroom.semesterId, classroomId: null });
    }

    const rows = await prisma.attendanceDayNote.findMany({
      where: {
        userId,
        OR: scopeFilters,
        ...(startDate || endDate ? { date: dateFilter } : {}),
      },
      orderBy: [{ date: 'asc' }, { classroomId: 'asc' }],
    });

    // Classroom-specific note overrides semester-wide note on the same date
    const byDate = new Map<string, FormattedDayNote>();
    for (const row of rows) {
      const formatted = formatDayNoteRecord(row);
      const existing = byDate.get(formatted.date);
      if (!existing || formatted.scope === 'classroom') {
        byDate.set(formatted.date, formatted);
      }
    }

    return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  });
}

/**
 * Create or update a day note for a classroom or its active semester.
 */
export async function upsertClassroomDayNote(
  userId: number,
  input: UpsertDayNoteInput
): Promise<DayNoteServiceResult<FormattedDayNote>> {
  const classroom = await prisma.classroom.findFirst({
    where: { id: input.classroom_id, userId },
    select: { id: true, semesterId: true },
  });
  if (!classroom) {
    return { success: false, status: 404, message: 'Classroom not found or unauthorized' };
  }

  if (input.scope === 'semester' && !classroom.semesterId) {
    return {
      success: false,
      status: 400,
      message: 'ห้องเรียนนี้ยังไม่ได้เชื่อมกับภาคเรียน กรุณาเลือกบันทึกเฉพาะห้องเรียนนี้',
    };
  }

  const parsedDate = normalizeAttendanceDate(input.date);
  const cleanNote = input.note ? input.note.trim() : null;

  const saved = await prisma.$transaction(async (tx) => {
    const scopeWhere =
      input.scope === 'classroom'
        ? { userId, classroomId: classroom.id, date: parsedDate }
        : { userId, semesterId: classroom.semesterId!, classroomId: null, date: parsedDate };

    const existing = await tx.attendanceDayNote.findFirst({
      where: scopeWhere,
      select: { id: true },
    });

    if (existing) {
      return tx.attendanceDayNote.update({
        where: { id: existing.id },
        data: {
          type: input.type,
          title: input.title.trim(),
          note: cleanNote,
        },
      });
    }

    return tx.attendanceDayNote.create({
      data: {
        userId,
        classroomId: input.scope === 'classroom' ? classroom.id : null,
        semesterId: input.scope === 'semester' ? classroom.semesterId! : null,
        date: parsedDate,
        type: input.type,
        title: input.title.trim(),
        note: cleanNote,
      },
    });
  });

  invalidateDayNoteCaches(userId);
  return { success: true, data: formatDayNoteRecord(saved) };
}

/**
 * Delete a day note by ID or by classroom/date (+ optional scope).
 */
export async function deleteClassroomDayNote(
  userId: number,
  params: {
    id?: number;
    classroomId?: number;
    date?: string;
    scope?: DayNoteScope;
  }
): Promise<DayNoteServiceResult> {
  if (params.id) {
    const existing = await prisma.attendanceDayNote.findFirst({
      where: { id: params.id, userId },
      select: { id: true },
    });
    if (!existing) {
      return { success: false, status: 404, message: 'Day note not found or unauthorized' };
    }

    await prisma.attendanceDayNote.delete({ where: { id: existing.id } });
    invalidateDayNoteCaches(userId);
    return { success: true };
  }

  if (!params.classroomId || !params.date) {
    return { success: false, status: 400, message: 'Missing required parameters (id or classroom_id + date)' };
  }

  const classroom = await prisma.classroom.findFirst({
    where: { id: params.classroomId, userId },
    select: { id: true, semesterId: true },
  });
  if (!classroom) {
    return { success: false, status: 404, message: 'Classroom not found or unauthorized' };
  }

  const parsedDate = normalizeAttendanceDate(params.date);

  if (params.scope === 'semester') {
    if (!classroom.semesterId) {
      return { success: false, status: 404, message: 'Semester note not found' };
    }
    await prisma.attendanceDayNote.deleteMany({
      where: { userId, semesterId: classroom.semesterId, classroomId: null, date: parsedDate },
    });
  } else if (params.scope === 'classroom') {
    await prisma.attendanceDayNote.deleteMany({
      where: { userId, classroomId: classroom.id, date: parsedDate },
    });
  } else {
    // Delete classroom-level note first; if none, delete semester-level note
    const deletedClassroom = await prisma.attendanceDayNote.deleteMany({
      where: { userId, classroomId: classroom.id, date: parsedDate },
    });
    if (deletedClassroom.count === 0 && classroom.semesterId) {
      await prisma.attendanceDayNote.deleteMany({
        where: { userId, semesterId: classroom.semesterId, classroomId: null, date: parsedDate },
      });
    }
  }

  invalidateDayNoteCaches(userId);
  return { success: true };
}

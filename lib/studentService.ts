import prisma from '@/lib/prisma';
import { invalidateCache, userCacheKey, getOrSetCache } from '@/lib/cache';
import { formatStudentListItem } from '@/lib/formatters';
import { sanitizeExamScore, sanitizeFinalExamPayload } from '@/lib/sanitize';
import { normalizeGradeLevel, normalizeBranchDisplay } from '@/lib/studentSections';
import {
  persistAvatarDataUri,
  removeAvatarFileIfLocal,
  resolveStudentAvatarUrl,
  isStoredLocalAvatar,
} from '@/lib/avatarStorage';

export interface ListStudentsParams {
  userId: number;
  classroomId?: number;
  branch?: string | null;
  gradeLevel?: string | null;
  search?: string | null;
  page?: number;
  limit?: number;
  includeAvatar?: boolean;
  bypassCache?: boolean;
}

export interface CreateStudentInput {
  name: string;
  student_code?: string | null;
  grade_level?: string | null;
  branch?: string | null;
  email?: string | null;
  classroom_id?: number | null;
  avatar?: string | null;
}

export interface BulkUpdateStudentMetaInput {
  student_ids: number[];
  classroom_id?: number | null;
  grade_level?: string | null;
  branch?: string | null;
}

export interface ExamScoreUpdateInput {
  student_id: number | string;
  midterm_score?: number | string | null;
  final_score?: number | string | null;
  exam_status?: 'normal' | 'absent_final' | 'incomplete';
  affective_score?: number | string | null;
}

export type StudentServiceResult<T> =
  | { success: true; data: T }
  | { success: false; status: number; message: string };

export function invalidateStudentCaches(userId: number): void {
  invalidateCache(userCacheKey(userId, 'students'));
  invalidateCache(userCacheKey(userId, 'classrooms'));
  invalidateCache(userCacheKey(userId, 'dashboard'));
  invalidateCache(userCacheKey(userId, 'grades'));
  invalidateCache(userCacheKey(userId, 'scores'));
  invalidateCache(userCacheKey(userId, 'attendance'));
}

function withAvatarUrl<T extends { id: number; avatar?: string | null; updatedAt?: Date }>(s: T) {
  const { updatedAt, ...rest } = s;
  return {
    ...rest,
    avatar: resolveStudentAvatarUrl(s.id, s.avatar, updatedAt),
  };
}

async function cleanupUnsharedAvatars(avatarPaths: Array<string | null>): Promise<void> {
  const localPaths = Array.from(
    new Set(avatarPaths.filter((a): a is string => isStoredLocalAvatar(a)))
  );
  if (localPaths.length === 0) return;

  const stillReferenced = await prisma.student.findMany({
    where: { avatar: { in: localPaths } },
    select: { avatar: true },
  });
  const inUse = new Set(stillReferenced.map((s) => s.avatar));
  for (const p of localPaths) {
    if (!inUse.has(p)) {
      removeAvatarFileIfLocal(p);
    }
  }
}

/**
 * Lists students with optional filtering, search, avatar URL resolution, and pagination.
 */
export async function listStudents(params: ListStudentsParams) {
  const {
    userId,
    classroomId,
    branch,
    gradeLevel,
    search,
    page,
    limit,
    includeAvatar = false,
    bypassCache = false,
  } = params;

  const where: Record<string, unknown> = { userId };
  const andConditions: Array<Record<string, unknown>> = [];

  if (classroomId) {
    where.classroomId = classroomId;
  }
  if (branch) {
    if (branch === '__NONE__') {
      andConditions.push({ OR: [{ branch: null }, { branch: '' }] });
    } else {
      where.branch = branch;
    }
  }
  if (gradeLevel) {
    if (gradeLevel === '__NONE__') {
      andConditions.push({ OR: [{ gradeLevel: null }, { gradeLevel: '' }] });
    } else {
      where.gradeLevel = gradeLevel;
    }
  }
  if (search) {
    andConditions.push({
      OR: [{ name: { contains: search } }, { studentCode: { contains: search } }],
    });
  }
  if (andConditions.length > 0) {
    where.AND = andConditions;
  }

  const baseSelect = {
    id: true,
    name: true,
    studentCode: true,
    gradeLevel: true,
    branch: true,
    email: true,
    classroomId: true,
    classroom: { select: { name: true } },
    midtermScore: true,
    finalScore: true,
    examStatus: true,
    affectiveScore: true,
  };

  const selectFields = includeAvatar
    ? { ...baseSelect, avatar: true, updatedAt: true }
    : baseSelect;

  if (page !== undefined && limit !== undefined) {
    const skip = (page - 1) * limit;
    const pageCacheKey = userCacheKey(
      userId,
      'students:page',
      `${page}:${limit}:${classroomId || 'all'}:${branch || ''}:${gradeLevel || ''}:${search || ''}:${includeAvatar ? '1' : '0'}`
    );
    if (bypassCache) {
      invalidateCache(pageCacheKey);
    }

    return getOrSetCache(pageCacheKey, 45, async () => {
      const [total, students] = await Promise.all([
        prisma.student.count({ where }),
        prisma.student.findMany({
          where,
          select: selectFields,
          orderBy: [{ gradeLevel: 'asc' }, { studentCode: 'asc' }, { name: 'asc' }],
          skip,
          take: limit,
        }),
      ]);

      const mappedStudents = students.map((s) =>
        formatStudentListItem(includeAvatar ? withAvatarUrl(s) : s)
      );

      return {
        data: mappedStudents,
        meta: {
          total,
          page,
          limit,
          total_pages: Math.ceil(total / limit),
        },
      };
    });
  }

  const cacheKey = userCacheKey(
    userId,
    'students:list',
    `${classroomId || 'all'}:${branch || ''}:${gradeLevel || ''}:${search || ''}:${includeAvatar ? '1' : '0'}`
  );
  if (bypassCache) {
    invalidateCache(cacheKey);
  }

  const mappedStudents = await getOrSetCache(cacheKey, 45, async () => {
    const students = await prisma.student.findMany({
      where,
      select: selectFields,
      orderBy: [{ gradeLevel: 'asc' }, { studentCode: 'asc' }, { name: 'asc' }],
    });
    return students.map((s) => formatStudentListItem(includeAvatar ? withAvatarUrl(s) : s));
  });

  return { data: mappedStudents };
}

/**
 * Bulk-creates students inside a transaction after verifying classroom ownership.
 */
export async function bulkCreateStudents(
  userId: number,
  students: CreateStudentInput[]
): Promise<StudentServiceResult<{ message: string; count: number }>> {
  const classroomIds = Array.from(
    new Set(
      students
        .map((s) => s.classroom_id)
        .filter((id): id is number => typeof id === 'number' && id > 0)
    )
  );

  if (classroomIds.length > 0) {
    const ownedClassrooms = await prisma.classroom.findMany({
      where: { id: { in: classroomIds }, userId },
      select: { id: true },
    });
    const ownedSet = new Set(ownedClassrooms.map((c) => c.id));
    if (classroomIds.some((id) => !ownedSet.has(id))) {
      return {
        success: false,
        status: 403,
        message: 'One or more classrooms not found or unauthorized',
      };
    }
  }

  const data = students.map((s) => ({
    userId,
    name: s.name,
    studentCode: s.student_code || null,
    gradeLevel: s.grade_level ? normalizeGradeLevel(s.grade_level) || null : null,
    branch: s.branch ? normalizeBranchDisplay(s.branch) || null : null,
    email: s.email || null,
    classroomId: s.classroom_id ? Number(s.classroom_id) : null,
    avatar: s.avatar ? persistAvatarDataUri(s.avatar, 'student', { isPrivate: true }) : null,
  }));

  const result = await prisma.$transaction(async (tx) => {
    return tx.student.createMany({ data });
  });

  invalidateStudentCaches(userId);
  return {
    success: true,
    data: { message: `Created ${result.count} students`, count: result.count },
  };
}

/**
 * Creates a single student after verifying classroom ownership.
 */
export async function createSingleStudent(
  userId: number,
  input: CreateStudentInput
): Promise<StudentServiceResult<ReturnType<typeof formatStudentListItem>>> {
  if (input.classroom_id) {
    const ownedClassroom = await prisma.classroom.findFirst({
      where: { id: Number(input.classroom_id), userId },
      select: { id: true },
    });
    if (!ownedClassroom) {
      return { success: false, status: 403, message: 'Classroom not found or unauthorized' };
    }
  }

  const student = await prisma.student.create({
    data: {
      userId,
      name: input.name,
      studentCode: input.student_code || null,
      gradeLevel: input.grade_level ? normalizeGradeLevel(input.grade_level) || null : null,
      branch: input.branch ? normalizeBranchDisplay(input.branch) || null : null,
      email: input.email || null,
      classroomId: input.classroom_id ? Number(input.classroom_id) : null,
      avatar: input.avatar
        ? persistAvatarDataUri(input.avatar, 'student', { isPrivate: true })
        : null,
    },
    include: {
      classroom: { select: { name: true } },
    },
  });

  invalidateStudentCaches(userId);

  return {
    success: true,
    data: formatStudentListItem({
      ...student,
      avatar: resolveStudentAvatarUrl(student.id, student.avatar, student.updatedAt),
    }),
  };
}

/**
 * Bulk-updates student metadata (classroom, grade_level, branch).
 */
export async function bulkUpdateStudentMeta(
  userId: number,
  input: BulkUpdateStudentMetaInput
): Promise<StudentServiceResult<{ message: string; count: number }>> {
  const { student_ids, classroom_id, grade_level, branch } = input;

  if (classroom_id !== undefined && classroom_id !== null) {
    const ownedClassroom = await prisma.classroom.findFirst({
      where: { id: Number(classroom_id), userId },
      select: { id: true },
    });
    if (!ownedClassroom) {
      return {
        success: false,
        status: 403,
        message: 'Target classroom not found or unauthorized',
      };
    }
  }

  const updatePayload: Record<string, unknown> = {};
  if (classroom_id !== undefined) {
    updatePayload.classroomId = classroom_id ? Number(classroom_id) : null;
  }
  if (grade_level !== undefined) {
    updatePayload.gradeLevel = grade_level ? normalizeGradeLevel(grade_level) || null : null;
  }
  if (branch !== undefined) {
    updatePayload.branch = branch ? normalizeBranchDisplay(branch) || null : null;
  }

  if (Object.keys(updatePayload).length === 0) {
    return { success: false, status: 400, message: 'No fields specified to update' };
  }

  const result = await prisma.$transaction(async (tx) => {
    return tx.student.updateMany({
      where: { id: { in: student_ids }, userId },
      data: updatePayload,
    });
  });

  invalidateStudentCaches(userId);
  return {
    success: true,
    data: {
      message: `อัปเดตข้อมูลนักเรียนสำเร็จ ${result.count} คน`,
      count: result.count,
    },
  };
}

/**
 * Bulk-updates midterm, final, exam_status, and affective scores for owned students in a transaction.
 */
export async function bulkUpdateStudentExams(
  userId: number,
  scores: ExamScoreUpdateInput[]
): Promise<StudentServiceResult<{ message: string }>> {
  const studentIds = Array.from(
    new Set<number>(scores.map((s) => Number(s.student_id)).filter((id) => !isNaN(id)))
  );

  const ownedStudents = await prisma.student.findMany({
    where: { id: { in: studentIds }, userId },
    select: {
      id: true,
      midtermScore: true,
      finalScore: true,
      examStatus: true,
      affectiveScore: true,
      classroom: {
        select: { midtermMaxScore: true, finalMaxScore: true },
      },
    },
  });
  const ownedMap = new Map(ownedStudents.map((s) => [s.id, s]));

  const updateOperations = [];
  for (const score of scores) {
    const studentId = Number(score.student_id);
    const existing = ownedMap.get(studentId);
    if (!existing) continue;

    const maxMidterm =
      existing.classroom?.midtermMaxScore !== null &&
      existing.classroom?.midtermMaxScore !== undefined &&
      Number(existing.classroom.midtermMaxScore) > 0
        ? Number(existing.classroom.midtermMaxScore)
        : 100;
    const maxFinal =
      existing.classroom?.finalMaxScore !== null &&
      existing.classroom?.finalMaxScore !== undefined &&
      Number(existing.classroom.finalMaxScore) > 0
        ? Number(existing.classroom.finalMaxScore)
        : 100;

    const dataToUpdate: Record<string, unknown> = {};
    if (score.midterm_score !== undefined) {
      const nextMidterm = sanitizeExamScore(score.midterm_score, false, maxMidterm);
      const curMidterm = existing.midtermScore !== null ? Number(existing.midtermScore) : null;
      if (nextMidterm !== curMidterm) {
        dataToUpdate.midtermScore = nextMidterm;
      }
    }
    if (score.final_score !== undefined || score.exam_status !== undefined) {
      const { finalScore, examStatus } = sanitizeFinalExamPayload(
        score.final_score,
        score.exam_status,
        maxFinal
      );
      const curFinal = existing.finalScore !== null ? Number(existing.finalScore) : null;
      if (finalScore !== curFinal) {
        dataToUpdate.finalScore = finalScore;
      }
      if (examStatus !== existing.examStatus) {
        dataToUpdate.examStatus = examStatus;
      }
    }
    if (score.affective_score !== undefined) {
      const nextAffective = sanitizeExamScore(score.affective_score, false);
      const curAffective =
        existing.affectiveScore !== null ? Number(existing.affectiveScore) : null;
      if (nextAffective !== curAffective) {
        dataToUpdate.affectiveScore = nextAffective;
      }
    }

    if (Object.keys(dataToUpdate).length > 0) {
      updateOperations.push(
        prisma.student.update({
          where: { id: studentId },
          data: dataToUpdate,
        })
      );
    }
  }

  if (updateOperations.length > 0) {
    await prisma.$transaction(updateOperations);
  }

  invalidateStudentCaches(userId);
  return { success: true, data: { message: 'Scores updated' } };
}

export type DeleteStudentsMode =
  | { mode: 'all' }
  | { mode: 'ids'; ids: number[] }
  | { mode: 'classroom'; classroomId: number };

/**
 * Deletes students (all, specific IDs, or within a classroom) and cleans up orphaned avatar files.
 */
export async function deleteStudents(
  userId: number,
  target: DeleteStudentsMode
): Promise<StudentServiceResult<{ message: string; count: number }>> {
  if (target.mode === 'classroom') {
    const ownedClassroom = await prisma.classroom.findFirst({
      where: { id: target.classroomId, userId },
      select: { id: true },
    });
    if (!ownedClassroom) {
      return { success: false, status: 404, message: 'ไม่พบห้องเรียนหรือไม่มีสิทธิ์เข้าถึง' };
    }
  }

  const baseWhere =
    target.mode === 'all'
      ? { userId }
      : target.mode === 'ids'
        ? { id: { in: target.ids }, userId }
        : { userId, classroomId: target.classroomId };

  const avatarsToCheck = await prisma.student.findMany({
    where: {
      ...baseWhere,
      OR: [
        { avatar: { startsWith: '/uploads/avatars/' } },
        { avatar: { startsWith: 'private-avatar:' } },
      ],
    },
    select: { avatar: true },
  });

  const result = await prisma.student.deleteMany({
    where: baseWhere,
  });

  await cleanupUnsharedAvatars(avatarsToCheck.map((s) => s.avatar));
  invalidateStudentCaches(userId);

  const message =
    target.mode === 'all'
      ? `ลบนักเรียนทั้งหมดสำเร็จ ${result.count} คน`
      : target.mode === 'ids'
        ? `ลบนักเรียนสำเร็จ ${result.count} คน`
        : `ลบนักเรียนในห้องเรียนสำเร็จ ${result.count} คน`;

  return {
    success: true,
    data: { message, count: result.count },
  };
}

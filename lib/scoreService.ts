import prisma from '@/lib/prisma';
import { getOrSetCache, userCacheKey, invalidateCache } from '@/lib/cache';
import {
  formatScoreResponse,
  formatScoreStructureResponse,
  formatStudentListItem,
} from '@/lib/formatters';
import { calculateAffectiveScore } from '@/lib/affective';
import { extractClassroomWeights } from '@/lib/gradeCalculator';
import { sanitizeScore } from '@/lib/sanitize';

export interface ScoreStructureInput {
  lesson_number: number;
  lesson_name?: string;
  max_assignment_score?: number | string | null;
  max_post_test_score?: number | string | null;
  hours?: number | string;
}

export interface LessonScoreInput {
  student_id: number;
  assignment_score?: number | string | null;
  post_test_score?: number | string | null;
}

export interface BulkScoreInput extends LessonScoreInput {
  lesson_number: number;
}

export type ScoreServiceResult<T> =
  | { success: true; data: T }
  | { success: false; status: number; message: string };

interface ScoreCreateRow {
  studentId: number;
  classroomId: number;
  lessonNumber: number;
  assignmentScore: number | null;
  postTestScore: number | null;
}

interface ScoreUpdateRow {
  id: number;
  assignmentScore?: number | null;
  postTestScore?: number | null;
}

export function invalidateScoreCaches(userId: number, classroomId: number): void {
  invalidateCache(userCacheKey(userId, 'scores:matrix', classroomId));
  invalidateCache(userCacheKey(userId, 'grades:report', classroomId));
  invalidateCache(userCacheKey(userId, 'dashboard'));
}

async function verifyOwnedClassroom(userId: number, classroomId: number) {
  return prisma.classroom.findFirst({
    where: { id: classroomId, userId },
  });
}

async function executeScoreDiffTransaction(
  creates: ScoreCreateRow[],
  updates: ScoreUpdateRow[]
): Promise<void> {
  if (creates.length === 0 && updates.length === 0) return;

  await prisma.$transaction(
    async (tx) => {
      if (creates.length > 0) {
        await tx.studentScore.createMany({
          data: creates,
          skipDuplicates: true,
        });
      }
      const BATCH_SIZE = 25;
      for (let i = 0; i < updates.length; i += BATCH_SIZE) {
        const batch = updates.slice(i, i + BATCH_SIZE);
        await Promise.all(
          batch.map((upd) => {
            const { id, ...updateData } = upd;
            return tx.studentScore.update({
              where: { id },
              data: updateData,
            });
          })
        );
      }
    },
    {
      maxWait: 10000,
      timeout: 30000,
    }
  );
}

/**
 * Gets composite score matrix payload (classroom, students with affective scores, structures, scores).
 */
export async function getScoreMatrix(userId: number, classroomId: number) {
  const classroom = await verifyOwnedClassroom(userId, classroomId);
  if (!classroom) return null;

  return getOrSetCache(
    userCacheKey(userId, 'scores:matrix', classroomId),
    45,
    async () => {
      const [students, structures, scores, attendanceGrouped] = await Promise.all([
        prisma.student.findMany({
          where: { classroomId, userId },
          select: {
            id: true,
            studentCode: true,
            name: true,
            gradeLevel: true,
            branch: true,
            classroomId: true,
            midtermScore: true,
            finalScore: true,
            examStatus: true,
            affectiveScore: true,
          },
          orderBy: [{ gradeLevel: 'asc' }, { studentCode: 'asc' }, { name: 'asc' }],
        }),
        prisma.scoreStructure.findMany({
          where: { classroomId },
          select: {
            id: true,
            classroomId: true,
            lessonNumber: true,
            lessonName: true,
            maxAssignmentScore: true,
            maxPostTestScore: true,
            hours: true,
            createdAt: true,
            updatedAt: true,
          },
          orderBy: { lessonNumber: 'asc' },
        }),
        prisma.studentScore.findMany({
          where: { classroomId },
          select: {
            id: true,
            studentId: true,
            classroomId: true,
            lessonNumber: true,
            assignmentScore: true,
            postTestScore: true,
            createdAt: true,
            updatedAt: true,
          },
        }),
        prisma.attendance.groupBy({
          by: ['studentId', 'status'],
          where: { classroomId, status: { in: ['late', 'absent'] } },
          _count: true,
        }),
      ]);

      const attByStudent = new Map<number, { late: number; absent: number }>();
      for (const row of attendanceGrouped) {
        const e = attByStudent.get(row.studentId) ?? { late: 0, absent: 0 };
        if (row.status === 'late') e.late = row._count;
        else if (row.status === 'absent') e.absent = row._count;
        attByStudent.set(row.studentId, e);
      }

      const weightsConfig = extractClassroomWeights(classroom);

      return {
        classroom,
        students: students.map((s) => {
          const att = attByStudent.get(s.id);
          const calculatedAffective = calculateAffectiveScore({
            baseScore:
              s.affectiveScore !== null && s.affectiveScore !== undefined
                ? Number(s.affectiveScore)
                : null,
            maxWeight: weightsConfig.affectiveWeight,
            absentCount: att?.absent ?? 0,
            lateCount: att?.late ?? 0,
            absentDeduction: weightsConfig.absentDeductionScore,
            lateDeduction: weightsConfig.lateDeductionScore,
          });
          return {
            ...formatStudentListItem(s),
            affective_score: calculatedAffective,
          };
        }),
        structures: structures.map(formatScoreStructureResponse),
        scores: scores.map(formatScoreResponse),
      };
    }
  );
}

/**
 * Gets score structures for a classroom (cached 120s).
 */
export async function getScoreStructures(userId: number, classroomId: number) {
  const classroom = await verifyOwnedClassroom(userId, classroomId);
  if (!classroom) return null;

  return getOrSetCache(
    userCacheKey(userId, 'scores:structure', classroomId),
    120,
    async () => {
      const structures = await prisma.scoreStructure.findMany({
        where: { classroomId },
        orderBy: { lessonNumber: 'asc' },
      });
      return structures.map(formatScoreStructureResponse);
    }
  );
}

/**
 * Gets student scores for a classroom (optionally filtered by a single lessonNumber).
 */
export async function getClassroomScores(
  userId: number,
  classroomId: number,
  lessonNumber?: number
) {
  const classroom = await verifyOwnedClassroom(userId, classroomId);
  if (!classroom) return null;

  const where =
    lessonNumber !== undefined
      ? { classroomId, lessonNumber }
      : { classroomId };

  const scores = await prisma.studentScore.findMany({ where });
  return scores.map(formatScoreResponse);
}

/**
 * Upserts score structures for a classroom and trims trailing lessons when a full sequence from 1..N is provided.
 */
export async function saveScoreStructures(
  userId: number,
  classroomId: number,
  structures: ScoreStructureInput[]
): Promise<ScoreServiceResult<{ message: string }>> {
  const classroom = await verifyOwnedClassroom(userId, classroomId);
  if (!classroom) {
    return { success: false, status: 404, message: 'Classroom not found or unauthorized' };
  }

  const structOperations = structures
    .map((struct) => {
      const lessonNum = Number(struct.lesson_number);
      if (isNaN(lessonNum) || lessonNum < 1) return null;

      const maxAssign = sanitizeScore(struct.max_assignment_score) ?? 0;
      const maxPost = sanitizeScore(struct.max_post_test_score) ?? 0;
      const hrs = Math.max(0, Number(struct.hours) || 0);

      return prisma.scoreStructure.upsert({
        where: {
          classroomId_lessonNumber: {
            classroomId,
            lessonNumber: lessonNum,
          },
        },
        update: {
          lessonName: struct.lesson_name || '',
          maxAssignmentScore: maxAssign,
          maxPostTestScore: maxPost,
          hours: hrs,
        },
        create: {
          classroomId,
          lessonNumber: lessonNum,
          lessonName: struct.lesson_name || '',
          maxAssignmentScore: maxAssign,
          maxPostTestScore: maxPost,
          hours: hrs,
        },
      });
    })
    .filter((op): op is NonNullable<typeof op> => op !== null);

  if (structOperations.length > 0) {
    const validLessonNums = structures
      .map((s) => Number(s.lesson_number))
      .filter((n) => !isNaN(n) && n > 0);
    const maxLesson = Math.max(...validLessonNums);
    const isFullSequenceFromOne =
      maxLesson > 0 &&
      validLessonNums.includes(1) &&
      new Set(validLessonNums).size === maxLesson;

    await prisma.$transaction([
      ...structOperations,
      ...(isFullSequenceFromOne
        ? [
            prisma.scoreStructure.deleteMany({
              where: {
                classroomId,
                lessonNumber: { gt: maxLesson },
              },
            }),
          ]
        : []),
    ]);
  }

  invalidateCache(userCacheKey(userId, 'scores:structure', classroomId));
  invalidateScoreCaches(userId, classroomId);

  return { success: true, data: { message: 'Structure saved successfully' } };
}

/**
 * Saves student scores for a single lesson (diffed batch transaction).
 */
export async function saveLessonScores(
  userId: number,
  classroomId: number,
  lessonNum: number,
  scores: LessonScoreInput[]
): Promise<ScoreServiceResult<{ message: string; updatedCount: number }>> {
  const classroom = await verifyOwnedClassroom(userId, classroomId);
  if (!classroom) {
    return { success: false, status: 404, message: 'Classroom not found or unauthorized' };
  }

  const studentIds = Array.from(
    new Set(scores.map((s) => Number(s.student_id)).filter((id) => !isNaN(id)))
  );

  const ownedStudents = await prisma.student.findMany({
    where: { id: { in: studentIds }, classroomId, userId },
    select: { id: true },
  });
  const ownedStudentIds = new Set(ownedStudents.map((s) => s.id));

  const sanitizedMap = new Map<number, { assignVal?: number | null; postVal?: number | null }>();
  for (const score of scores) {
    const studentId = Number(score.student_id);
    if (!ownedStudentIds.has(studentId) || isNaN(studentId)) continue;

    sanitizedMap.set(studentId, {
      assignVal: sanitizeScore(score.assignment_score),
      postVal: sanitizeScore(score.post_test_score),
    });
  }

  const existingScores = await prisma.studentScore.findMany({
    where: {
      classroomId,
      lessonNumber: lessonNum,
      studentId: { in: Array.from(sanitizedMap.keys()) },
    },
    select: { id: true, studentId: true, assignmentScore: true, postTestScore: true },
  });

  const existingMap = new Map<
    number,
    { id: number; assignmentScore: number | null; postTestScore: number | null }
  >();
  for (const es of existingScores) {
    existingMap.set(es.studentId, {
      id: es.id,
      assignmentScore: es.assignmentScore !== null ? Number(es.assignmentScore) : null,
      postTestScore: es.postTestScore !== null ? Number(es.postTestScore) : null,
    });
  }

  const updates: ScoreUpdateRow[] = [];
  const creates: ScoreCreateRow[] = [];

  for (const [studentId, data] of sanitizedMap.entries()) {
    const existing = existingMap.get(studentId);
    if (existing) {
      let hasDiff = false;
      const updateData: ScoreUpdateRow = { id: existing.id };
      if (data.assignVal !== undefined && data.assignVal !== existing.assignmentScore) {
        updateData.assignmentScore = data.assignVal;
        hasDiff = true;
      }
      if (data.postVal !== undefined && data.postVal !== existing.postTestScore) {
        updateData.postTestScore = data.postVal;
        hasDiff = true;
      }
      if (hasDiff) updates.push(updateData);
    } else {
      creates.push({
        studentId,
        classroomId,
        lessonNumber: lessonNum,
        assignmentScore: data.assignVal ?? null,
        postTestScore: data.postVal ?? null,
      });
    }
  }

  await executeScoreDiffTransaction(creates, updates);
  invalidateScoreCaches(userId, classroomId);

  return {
    success: true,
    data: {
      message: 'Scores saved successfully',
      updatedCount: creates.length + updates.length,
    },
  };
}

/**
 * Saves bulk weekly scores across lessons (diffed batch transaction).
 */
export async function saveBulkScores(
  userId: number,
  classroomId: number,
  bulkScores: BulkScoreInput[]
): Promise<ScoreServiceResult<{ message: string; updatedCount: number }>> {
  const classroom = await verifyOwnedClassroom(userId, classroomId);
  if (!classroom) {
    return { success: false, status: 404, message: 'Classroom not found or unauthorized' };
  }

  const studentIds = Array.from(
    new Set(bulkScores.map((s) => Number(s.student_id)).filter((id) => !isNaN(id)))
  );

  const ownedStudents = await prisma.student.findMany({
    where: { id: { in: studentIds }, classroomId, userId },
    select: { id: true },
  });
  const ownedStudentIds = new Set(ownedStudents.map((s) => s.id));

  const sanitizedMap = new Map<
    string,
    {
      studentId: number;
      lessonNumber: number;
      assignmentScore?: number | null;
      postTestScore?: number | null;
    }
  >();

  for (const score of bulkScores) {
    const studentId = Number(score.student_id);
    const lessonNum = Number(score.lesson_number);
    if (!ownedStudentIds.has(studentId) || isNaN(lessonNum) || lessonNum < 1) continue;

    const key = `${studentId}_${lessonNum}`;
    const item = sanitizedMap.get(key) || {
      studentId,
      lessonNumber: lessonNum,
    };

    if (score.assignment_score !== undefined) {
      item.assignmentScore = sanitizeScore(score.assignment_score);
    }
    if (score.post_test_score !== undefined) {
      item.postTestScore = sanitizeScore(score.post_test_score);
    }

    sanitizedMap.set(key, item);
  }

  if (sanitizedMap.size === 0) {
    return {
      success: true,
      data: { message: 'No valid scores to save', updatedCount: 0 },
    };
  }

  const existingScores = await prisma.studentScore.findMany({
    where: {
      classroomId,
      studentId: { in: Array.from(ownedStudentIds) },
    },
    select: {
      id: true,
      studentId: true,
      lessonNumber: true,
      assignmentScore: true,
      postTestScore: true,
    },
  });

  const existingMap = new Map<
    string,
    { id: number; assignmentScore: number | null; postTestScore: number | null }
  >();
  for (const es of existingScores) {
    existingMap.set(`${es.studentId}_${es.lessonNumber}`, {
      id: es.id,
      assignmentScore: es.assignmentScore !== null ? Number(es.assignmentScore) : null,
      postTestScore: es.postTestScore !== null ? Number(es.postTestScore) : null,
    });
  }

  const updates: ScoreUpdateRow[] = [];
  const creates: ScoreCreateRow[] = [];

  for (const [key, item] of sanitizedMap.entries()) {
    const existing = existingMap.get(key);
    if (existing) {
      let hasDiff = false;
      const updateData: ScoreUpdateRow = { id: existing.id };

      if (item.assignmentScore !== undefined && existing.assignmentScore !== item.assignmentScore) {
        updateData.assignmentScore = item.assignmentScore;
        hasDiff = true;
      }
      if (item.postTestScore !== undefined && existing.postTestScore !== item.postTestScore) {
        updateData.postTestScore = item.postTestScore;
        hasDiff = true;
      }

      if (hasDiff) updates.push(updateData);
    } else {
      creates.push({
        studentId: item.studentId,
        classroomId,
        lessonNumber: item.lessonNumber,
        assignmentScore: item.assignmentScore ?? null,
        postTestScore: item.postTestScore ?? null,
      });
    }
  }

  await executeScoreDiffTransaction(creates, updates);
  invalidateScoreCaches(userId, classroomId);

  return {
    success: true,
    data: {
      message: 'Bulk scores saved successfully',
      updatedCount: creates.length + updates.length,
    },
  };
}

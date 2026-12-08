import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { withAuth } from '@/lib/apiHandler';
import { getOrSetCache, userCacheKey, invalidateCache } from '@/lib/cache';
import {
  formatScoreResponse,
  formatScoreStructureResponse,
  formatStudentListItem,
} from '@/lib/formatters';
import { sanitizeScore } from '@/lib/sanitize';
import {
  validateData,
  SaveScoreStructureSchema,
  SaveLessonScoresSchema,
  SaveBulkScoresSchema,
} from '@/lib/validation';

export const GET = withAuth(async (request, user) => {
  const { searchParams } = new URL(request.url);
  const classroomId = searchParams.get('classroom_id');
  const lessonNumber = searchParams.get('lesson_number');
  const mode = searchParams.get('mode');

  if (!classroomId) {
    return NextResponse.json({ message: 'classroom_id required' }, { status: 400 });
  }

  const numericClassroomId = Number(classroomId);

  // Verify classroom ownership
  const classroom = await prisma.classroom.findFirst({
    where: { id: numericClassroomId, userId: user.id },
  });
  if (!classroom) return NextResponse.json({ message: 'Classroom not found or unauthorized' }, { status: 404 });

  // Composite Matrix Mode (Single payload response with caching)
  if (mode === 'matrix') {
    const matrixData = await getOrSetCache(
      userCacheKey(user.id, 'scores:matrix', numericClassroomId),
      45,
      async () => {
        const [students, structures, scores] = await Promise.all([
          prisma.student.findMany({
            where: { classroomId: numericClassroomId, userId: user.id },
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
            where: { classroomId: numericClassroomId },
            select: {
              id: true,
              classroomId: true,
              lessonNumber: true,
              lessonName: true,
              assignmentTitle: true,
              assignmentDesc: true,
              dueDate: true,
              isPublished: true,
              maxAssignmentScore: true,
              maxPostTestScore: true,
              hours: true,
              createdAt: true,
              updatedAt: true,
            },
            orderBy: { lessonNumber: 'asc' },
          }),
          prisma.studentScore.findMany({
            where: { classroomId: numericClassroomId },
            select: {
              id: true,
              studentId: true,
              classroomId: true,
              lessonNumber: true,
              assignmentScore: true,
              postTestScore: true,
              submissionStatus: true,
              submittedAt: true,
              submissionNote: true,
              createdAt: true,
              updatedAt: true,
            },
          }),
        ]);

        return {
          classroom,
          students: students.map(formatStudentListItem),
          structures: structures.map(formatScoreStructureResponse),
          scores: scores.map(formatScoreResponse),
        };
      }
    );

    return NextResponse.json({
      data: matrixData,
    });
  }

  // Get structures
  if (searchParams.get('type') === 'structure') {
    const mappedStructures = await getOrSetCache(
      userCacheKey(user.id, 'scores:structure', numericClassroomId),
      120,
      async () => {
        const structures = await prisma.scoreStructure.findMany({
          where: { classroomId: numericClassroomId },
          orderBy: { lessonNumber: 'asc' },
        });
        return structures.map(formatScoreStructureResponse);
      }
    );
    return NextResponse.json({ data: mappedStructures });
  }

  // Get student scores for a specific lesson
  if (lessonNumber) {
    const scores = await prisma.studentScore.findMany({
      where: { classroomId: numericClassroomId, lessonNumber: Number(lessonNumber) },
    });
    return NextResponse.json({ data: scores.map(formatScoreResponse) });
  }

  // Get all student scores for classroom
  const scores = await prisma.studentScore.findMany({
    where: { classroomId: numericClassroomId },
  });
  return NextResponse.json({ data: scores.map(formatScoreResponse) });
}, 'Failed to get scores');

export const POST = withAuth(async (request, user) => {
  const { searchParams } = new URL(request.url);
  const body = await request.json();

  const classroomId = Number(body.classroom_id || searchParams.get('classroom_id'));
  if (!classroomId) {
    return NextResponse.json({ message: 'classroom_id required' }, { status: 400 });
  }

  // Verify classroom ownership
  const classroom = await prisma.classroom.findFirst({
    where: { id: classroomId, userId: user.id },
  });
  if (!classroom) return NextResponse.json({ message: 'Classroom not found or unauthorized' }, { status: 404 });

  // Save score structure (Batch Transaction)
  if (body.type === 'structure' || searchParams.get('type') === 'structure' || body.structures) {
    const validation = validateData(body, SaveScoreStructureSchema);
    if (!validation.success) {
      return validation.response;
    }
    const structures = validation.data.structures;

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
    invalidateCache(userCacheKey(user.id, 'scores:structure', classroomId));
    invalidateCache(userCacheKey(user.id, 'scores:matrix', classroomId));
    invalidateCache(userCacheKey(user.id, 'assignments', classroomId));
    invalidateCache(userCacheKey(user.id, 'grades:report', classroomId));
    return NextResponse.json({ message: 'Structure saved successfully' });
  }

  // Save student scores for a single lesson (Optimized Batch)
  if (body.scores && body.lesson_number !== undefined) {
    const validation = validateData(body, SaveLessonScoresSchema);
    if (!validation.success) {
      return validation.response;
    }
    const { scores, lesson_number: lessonNum } = validation.data;
    const studentIds = Array.from(new Set(scores.map((s) => Number(s.student_id)).filter((id) => !isNaN(id))));

    const ownedStudents = await prisma.student.findMany({
      where: { id: { in: studentIds }, classroomId, userId: user.id },
      select: { id: true },
    });
    const ownedStudentIds = new Set(ownedStudents.map((s) => s.id));

    // Deduplicate by studentId
    const sanitizedMap = new Map<number, { assignVal?: number | null; postVal?: number | null }>();
    for (const score of scores) {
      const studentId = Number(score.student_id);
      if (!ownedStudentIds.has(studentId) || isNaN(studentId)) continue; // Security isolation check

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
      select: {
        id: true,
        studentId: true,
        assignmentScore: true,
        postTestScore: true,
        submissionStatus: true,
        submittedAt: true,
      },
    });

    const existingMap = new Map<
      number,
      {
        id: number;
        assignmentScore: number | null;
        postTestScore: number | null;
        submissionStatus: 'missing' | 'submitted' | 'late' | 'excused';
        submittedAt: Date | null;
      }
    >();
    for (const es of existingScores) {
      existingMap.set(es.studentId, {
        id: es.id,
        assignmentScore: es.assignmentScore !== null ? Number(es.assignmentScore) : null,
        postTestScore: es.postTestScore !== null ? Number(es.postTestScore) : null,
        submissionStatus: es.submissionStatus,
        submittedAt: es.submittedAt,
      });
    }

    const updates: Array<{
      id: number;
      assignmentScore?: number | null;
      postTestScore?: number | null;
      submissionStatus?: 'missing' | 'submitted' | 'late' | 'excused';
      submittedAt?: Date | null;
    }> = [];
    const creates: Array<{
      studentId: number;
      classroomId: number;
      lessonNumber: number;
      assignmentScore: number | null;
      postTestScore: number | null;
      submissionStatus: 'missing' | 'submitted' | 'late' | 'excused';
      submittedAt: Date | null;
    }> = [];
    const now = new Date();

    for (const [studentId, data] of sanitizedMap.entries()) {
      const existing = existingMap.get(studentId);
      const hasPositiveAssign = data.assignVal !== undefined && data.assignVal !== null && data.assignVal > 0;
      if (existing) {
        let hasDiff = false;
        const updateData: (typeof updates)[number] = {
          id: existing.id,
        };
        if (data.assignVal !== undefined && data.assignVal !== existing.assignmentScore) {
          updateData.assignmentScore = data.assignVal;
          hasDiff = true;
          if (hasPositiveAssign && existing.submissionStatus === 'missing') {
            updateData.submissionStatus = 'submitted';
            updateData.submittedAt = existing.submittedAt ?? now;
          }
        }
        if (data.postVal !== undefined && data.postVal !== existing.postTestScore) {
          updateData.postTestScore = data.postVal;
          hasDiff = true;
        }
        if (hasDiff) {
          updates.push(updateData);
        }
      } else {
        creates.push({
          studentId,
          classroomId,
          lessonNumber: lessonNum,
          assignmentScore: data.assignVal ?? null,
          postTestScore: data.postVal ?? null,
          submissionStatus: hasPositiveAssign ? 'submitted' : 'missing',
          submittedAt: hasPositiveAssign ? now : null,
        });
      }
    }

    if (creates.length > 0 || updates.length > 0) {
      await prisma.$transaction(async (tx) => {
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
      });
    }

    // Prefixes must match the cached keys: `scores:matrix:{cid}` and `grades:report:{cid}`
    invalidateCache(userCacheKey(user.id, 'scores:matrix', classroomId));
    invalidateCache(userCacheKey(user.id, 'assignments', classroomId));
    invalidateCache(userCacheKey(user.id, 'grades:report', classroomId));
    invalidateCache(userCacheKey(user.id, 'dashboard'));

    return NextResponse.json({ message: 'Scores saved successfully', updatedCount: creates.length + updates.length });
  }

  // Bulk weekly scores (Full Matrix Save via Optimized Batch)
  if (body.scores && body.lesson_number === undefined) {
    const validation = validateData(body, SaveBulkScoresSchema);
    if (!validation.success) {
      return validation.response;
    }
    const bulkScores = validation.data.scores;
    const studentIds = Array.from(new Set(bulkScores.map((s) => Number(s.student_id)).filter((id) => !isNaN(id))));

    const ownedStudents = await prisma.student.findMany({
      where: { id: { in: studentIds }, classroomId, userId: user.id },
      select: { id: true },
    });
    const ownedStudentIds = new Set(ownedStudents.map((s) => s.id));

    // 1. Deduplicate by studentId + lessonNumber (keep the latest valid entry)
    const sanitizedMap = new Map<string, {
      studentId: number;
      lessonNumber: number;
      assignmentScore?: number | null;
      postTestScore?: number | null;
    }>();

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
      return NextResponse.json({ message: 'No valid scores to save', updatedCount: 0 });
    }

    // 2. Fetch existing records in this classroom to separate into UPDATE vs CREATE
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
        submissionStatus: true,
        submittedAt: true,
      },
    });

    const existingMap = new Map<
      string,
      {
        id: number;
        assignmentScore: number | null;
        postTestScore: number | null;
        submissionStatus: 'missing' | 'submitted' | 'late' | 'excused';
        submittedAt: Date | null;
      }
    >();
    for (const es of existingScores) {
      existingMap.set(`${es.studentId}_${es.lessonNumber}`, {
        id: es.id,
        assignmentScore: es.assignmentScore !== null ? Number(es.assignmentScore) : null,
        postTestScore: es.postTestScore !== null ? Number(es.postTestScore) : null,
        submissionStatus: es.submissionStatus,
        submittedAt: es.submittedAt,
      });
    }

    const updates: Array<{
      id: number;
      assignmentScore?: number | null;
      postTestScore?: number | null;
      submissionStatus?: 'missing' | 'submitted' | 'late' | 'excused';
      submittedAt?: Date | null;
    }> = [];
    const creates: Array<{
      studentId: number;
      classroomId: number;
      lessonNumber: number;
      assignmentScore: number | null;
      postTestScore: number | null;
      submissionStatus: 'missing' | 'submitted' | 'late' | 'excused';
      submittedAt: Date | null;
    }> = [];
    const nowBulk = new Date();

    for (const [key, item] of sanitizedMap.entries()) {
      const existing = existingMap.get(key);
      const hasPositiveAssign = item.assignmentScore !== undefined && item.assignmentScore !== null && item.assignmentScore > 0;
      if (existing) {
        // Compare with existing score to avoid redundant updates for unchanged cells
        let hasDiff = false;
        const updateData: (typeof updates)[number] = { id: existing.id };

        if (item.assignmentScore !== undefined) {
          const currentVal = existing.assignmentScore;
          const newVal = item.assignmentScore;
          if (currentVal !== newVal) {
            updateData.assignmentScore = newVal;
            hasDiff = true;
            if (hasPositiveAssign && existing.submissionStatus === 'missing') {
              updateData.submissionStatus = 'submitted';
              updateData.submittedAt = existing.submittedAt ?? nowBulk;
            }
          }
        }
        if (item.postTestScore !== undefined) {
          const currentVal = existing.postTestScore;
          const newVal = item.postTestScore;
          if (currentVal !== newVal) {
            updateData.postTestScore = newVal;
            hasDiff = true;
          }
        }

        if (hasDiff) {
          updates.push(updateData);
        }
      } else {
        creates.push({
          studentId: item.studentId,
          classroomId,
          lessonNumber: item.lessonNumber,
          assignmentScore: item.assignmentScore ?? null,
          postTestScore: item.postTestScore ?? null,
          submissionStatus: hasPositiveAssign ? 'submitted' : 'missing',
          submittedAt: hasPositiveAssign ? nowBulk : null,
        });
      }
    }

    // 3. Execute creates and updates cleanly in a transaction with proper batching & timeout
    if (creates.length > 0 || updates.length > 0) {
      await prisma.$transaction(
        async (tx) => {
          // Fast batch insert for new scores
          if (creates.length > 0) {
            await tx.studentScore.createMany({
              data: creates,
              skipDuplicates: true,
            });
          }

          // Concurrent chunked updates (25 queries per batch) to prevent P2028 transaction timeout
          const BATCH_SIZE = 25;
          for (let i = 0; i < updates.length; i += BATCH_SIZE) {
            const batch = updates.slice(i, i + BATCH_SIZE);
            await Promise.all(
              batch.map((upd) => {
                const { id, ...data } = upd;
                return tx.studentScore.update({
                  where: { id },
                  data,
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

    invalidateCache(userCacheKey(user.id, 'scores:matrix', classroomId));
    invalidateCache(userCacheKey(user.id, 'assignments', classroomId));
    invalidateCache(userCacheKey(user.id, 'grades:report', classroomId));
    invalidateCache(userCacheKey(user.id, 'dashboard'));

    return NextResponse.json({
      message: 'Bulk scores saved successfully',
      updatedCount: creates.length + updates.length,
    });
  }

  return NextResponse.json({ message: 'Invalid request payload' }, { status: 400 });
}, 'Failed to save scores');

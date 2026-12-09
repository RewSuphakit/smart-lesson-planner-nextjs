import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { withAuth } from '@/lib/apiHandler';
import { UpdateStudentExamScoresSchema, validateRequestBody } from '@/lib/validation';
import { invalidateCache, userCacheKey } from '@/lib/cache';
import { sanitizeExamScore, sanitizeFinalExamPayload } from '@/lib/sanitize';

export const PUT = withAuth(async (request, user) => {
  const validation = await validateRequestBody(request, UpdateStudentExamScoresSchema);
  if (!validation.success) {
    return validation.response;
  }

  const body = validation.data;

  const studentIds: number[] = Array.from(
    new Set(body.scores.map((s: { student_id: string | number }) => Number(s.student_id)).filter((id: number) => !isNaN(id)))
  );

  const ownedStudents = await prisma.student.findMany({
    where: { id: { in: studentIds }, userId: user.id },
    select: {
      id: true,
      classroom: {
        select: { midtermMaxScore: true, finalMaxScore: true },
      },
    },
  });
  const ownedMaxMap = new Map(
    ownedStudents.map((s) => [
      s.id,
      {
        midterm:
          s.classroom?.midtermMaxScore !== null &&
          s.classroom?.midtermMaxScore !== undefined &&
          Number(s.classroom.midtermMaxScore) > 0
            ? Number(s.classroom.midtermMaxScore)
            : 100,
        final:
          s.classroom?.finalMaxScore !== null &&
          s.classroom?.finalMaxScore !== undefined &&
          Number(s.classroom.finalMaxScore) > 0
            ? Number(s.classroom.finalMaxScore)
            : 100,
      },
    ])
  );

  // Group students with identical score payloads so bulk updates (e.g. resetting affective score)
  // execute a single `updateMany` query instead of N individual `update` queries.
  const groupedUpdates = new Map<string, { data: Record<string, unknown>; ids: number[] }>();

  for (const score of body.scores) {
    const studentId = Number(score.student_id);
    const maxScores = ownedMaxMap.get(studentId);
    if (!maxScores) {
      continue;
    }

    const dataToUpdate: Record<string, unknown> = {};
    if (score.midterm_score !== undefined) {
      dataToUpdate.midtermScore = sanitizeExamScore(score.midterm_score, false, maxScores.midterm);
    }
    if (score.final_score !== undefined || score.exam_status !== undefined) {
      const { finalScore, examStatus } = sanitizeFinalExamPayload(score.final_score, score.exam_status, maxScores.final);
      dataToUpdate.finalScore = finalScore;
      dataToUpdate.examStatus = examStatus;
    }
    if (score.affective_score !== undefined) {
      dataToUpdate.affectiveScore = sanitizeExamScore(score.affective_score, false);
    }

    if (Object.keys(dataToUpdate).length > 0) {
      const key = JSON.stringify(dataToUpdate);
      const existing = groupedUpdates.get(key);
      if (existing) {
        existing.ids.push(studentId);
      } else {
        groupedUpdates.set(key, { data: dataToUpdate, ids: [studentId] });
      }
    }
  }

  const updateOperations = Array.from(groupedUpdates.values()).map(({ data, ids }) =>
    ids.length === 1
      ? prisma.student.update({
          where: { id: ids[0] },
          data,
        })
      : prisma.student.updateMany({
          where: { id: { in: ids }, userId: user.id },
          data,
        })
  );

  if (updateOperations.length > 0) {
    await prisma.$transaction(updateOperations);
  }

  invalidateCache(userCacheKey(user.id, 'grades'));
  invalidateCache(userCacheKey(user.id, 'scores'));
  invalidateCache(userCacheKey(user.id, 'students'));
  invalidateCache(userCacheKey(user.id, 'dashboard'));
  invalidateCache(userCacheKey(user.id, 'classrooms'));

  return NextResponse.json({ message: 'Exams updated successfully' });
}, 'Failed to update exams');

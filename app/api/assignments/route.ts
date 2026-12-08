import { NextResponse } from 'next/server';
import { SubmissionStatus } from '@prisma/client';
import prisma from '@/lib/prisma';
import { withAuth } from '@/lib/apiHandler';
import { getOrSetCache, invalidateCache, userCacheKey } from '@/lib/cache';
import { resolveTargetWeeks, resolveCurrentTeachingWeek } from '@/lib/semester';
import { formatStudentListItem, normalizeAttendanceDate } from '@/lib/formatters';
import { sanitizeScore } from '@/lib/sanitize';
import { resolveSubmissionStatus } from '@/lib/submissionStatus';
import {
  validateData,
  SaveAssignmentMetaSchema,
  SaveAssignmentSubmissionsSchema,
} from '@/lib/validation';

/**
 * GET /api/assignments?classroom_id=...
 * Returns classroom assignment definitions (weekly lessons), student list, and submission statuses.
 */
export const GET = withAuth(async (request, user) => {
  const { searchParams } = new URL(request.url);
  const classroomIdParam = searchParams.get('classroom_id');

  if (!classroomIdParam) {
    return NextResponse.json({ message: 'classroom_id required' }, { status: 400 });
  }

  const classroomId = Number(classroomIdParam);
  if (isNaN(classroomId) || classroomId <= 0) {
    return NextResponse.json({ message: 'Invalid classroom_id' }, { status: 400 });
  }

  const classroom = await prisma.classroom.findFirst({
    where: { id: classroomId, userId: user.id },
    include: { semester: { select: { startDate: true } } },
  });
  if (!classroom) {
    return NextResponse.json({ message: 'Classroom not found or unauthorized' }, { status: 404 });
  }

  const bypassCache = searchParams.get('fresh') === '1';
  const cacheKey = userCacheKey(user.id, 'assignments', classroomId);
  if (bypassCache) {
    invalidateCache(cacheKey);
  }

  const payload = await getOrSetCache(cacheKey, 45, async () => {
    const [students, structures, scores, attendanceDates, weeklySchedules] = await Promise.all([
      prisma.student.findMany({
        where: { classroomId, userId: user.id },
        select: {
          id: true,
          studentCode: true,
          name: true,
          gradeLevel: true,
          branch: true,
          classroomId: true,
        },
        orderBy: [{ gradeLevel: 'asc' }, { studentCode: 'asc' }, { name: 'asc' }],
      }),
      prisma.scoreStructure.findMany({
        where: { classroomId },
        orderBy: { lessonNumber: 'asc' },
      }),
      prisma.studentScore.findMany({
        where: { classroomId },
        select: {
          id: true,
          studentId: true,
          lessonNumber: true,
          assignmentScore: true,
          submissionStatus: true,
          submittedAt: true,
          submissionNote: true,
        },
      }),
      prisma.attendance.findMany({
        where: { classroomId },
        select: { date: true },
        distinct: ['date'],
        orderBy: { date: 'asc' },
      }),
      prisma.weeklySchedule.findMany({
        where: { classroomId },
        select: { dayOfWeek: true },
      }),
    ]);

    const targetWeeks = resolveTargetWeeks(classroom);
    const defaultTeachingWeeks = (classroom.curriculumType ?? 'pvch') === 'pvs' ? 14 : Math.max(1, targetWeeks - 1);
    const maxStructWeek = structures.reduce((max, s) => Math.max(max, s.lessonNumber), 0);
    const totalAssignmentWeeks = Math.max(defaultTeachingWeeks, maxStructWeek);

    const earliestAttendanceDate = attendanceDates.length > 0 ? attendanceDates[0].date : null;
    const effectiveStartDate =
      classroom.semesterStartDate ||
      classroom.semester?.startDate ||
      earliestAttendanceDate;

    let highestScoredWeek = 0;
    for (const sc of scores) {
      if (sc.assignmentScore !== null && Number(sc.assignmentScore) > 0) {
        if (sc.lessonNumber > highestScoredWeek) highestScoredWeek = sc.lessonNumber;
      }
    }

    const currentTeachingWeek = resolveCurrentTeachingWeek({
      startDate: effectiveStartDate,
      totalWeeks: totalAssignmentWeeks,
      highestScoredWeek,
      attendanceDatesCount: attendanceDates.length,
      timetableDays: Array.from(new Set(weeklySchedules.map((w) => w.dayOfWeek))),
    });

    const structureMap = new Map(structures.map((s) => [s.lessonNumber, s]));
    const scoreByKey = new Map<string, (typeof scores)[number]>();
    for (const sc of scores) {
      scoreByKey.set(`${sc.studentId}_${sc.lessonNumber}`, sc);
    }

    const submissions: Array<{
      student_id: number;
      lesson_number: number;
      submission_status: SubmissionStatus;
      assignment_score: number | null;
      submitted_at: string | null;
      submission_note: string | null;
    }> = [];

    const assignments = [];
    for (let w = 1; w <= totalAssignmentWeeks; w++) {
      const st = structureMap.get(w);
      const maxAssign = st?.maxAssignmentScore != null ? Number(st.maxAssignmentScore) : 10;

      let submittedCount = 0;
      let lateCount = 0;
      let missingCount = 0;
      let excusedCount = 0;
      let gradedCount = 0;

      for (const student of students) {
        const sc = scoreByKey.get(`${student.id}_${w}`);
        const status = resolveSubmissionStatus({
          submissionStatus: sc?.submissionStatus,
          assignmentScore: sc?.assignmentScore,
        }) as SubmissionStatus;

        const scoreVal = sc?.assignmentScore != null ? Number(sc.assignmentScore) : null;
        if (scoreVal !== null && scoreVal > 0) {
          gradedCount++;
        }

        if (status === 'submitted') submittedCount++;
        else if (status === 'late') lateCount++;
        else if (status === 'excused') excusedCount++;
        else missingCount++;

        if (sc || status !== 'missing') {
          submissions.push({
            student_id: student.id,
            lesson_number: w,
            submission_status: status,
            assignment_score: scoreVal,
            submitted_at: sc?.submittedAt ? sc.submittedAt.toISOString() : null,
            submission_note: sc?.submissionNote ?? null,
          });
        }
      }

      assignments.push({
        lesson_number: w,
        lesson_name: st?.lessonName || `สัปดาห์ที่ ${w}`,
        assignment_title: st?.assignmentTitle ?? null,
        assignment_desc: st?.assignmentDesc ?? null,
        due_date: st?.dueDate ? st.dueDate.toISOString().split('T')[0] : null,
        is_published: st?.isPublished ?? true,
        max_assignment_score: maxAssign,
        submitted_count: submittedCount,
        late_count: lateCount,
        missing_count: missingCount,
        excused_count: excusedCount,
        graded_count: gradedCount,
      });
    }

    return {
      classroom: {
        id: classroom.id,
        name: classroom.name,
        curriculum_type: classroom.curriculumType,
        total_weeks: totalAssignmentWeeks,
        current_teaching_week: currentTeachingWeek,
      },
      students: students.map(formatStudentListItem),
      assignments,
      submissions,
    };
  });

  return NextResponse.json({ data: payload });
}, 'Failed to get assignments');

/**
 * PUT /api/assignments
 * Updates assignment metadata (title, description, due_date, is_published, max_assignment_score) for a lesson.
 */
export const PUT = withAuth(async (request, user) => {
  const body = await request.json().catch(() => null);
  const validation = validateData(body, SaveAssignmentMetaSchema);
  if (!validation.success) {
    return validation.response;
  }

  const {
    classroom_id: classroomId,
    lesson_number: lessonNumber,
    lesson_name: lessonName,
    assignment_title: assignmentTitle,
    assignment_desc: assignmentDesc,
    due_date: dueDateStr,
    is_published: isPublished,
    max_assignment_score: maxAssignmentScore,
  } = validation.data;

  const classroom = await prisma.classroom.findFirst({
    where: { id: classroomId, userId: user.id },
    select: { id: true },
  });
  if (!classroom) {
    return NextResponse.json({ message: 'Classroom not found or unauthorized' }, { status: 404 });
  }

  let parsedDueDate: Date | null | undefined = undefined;
  if (dueDateStr !== undefined) {
    parsedDueDate = dueDateStr ? normalizeAttendanceDate(dueDateStr) : null;
  }

  const updateData: Record<string, unknown> = {};
  if (lessonName !== undefined) updateData.lessonName = lessonName.trim();
  if (assignmentTitle !== undefined) updateData.assignmentTitle = assignmentTitle ? assignmentTitle.trim() : null;
  if (assignmentDesc !== undefined) updateData.assignmentDesc = assignmentDesc ? assignmentDesc.trim() : null;
  if (parsedDueDate !== undefined) updateData.dueDate = parsedDueDate;
  if (isPublished !== undefined) updateData.isPublished = isPublished;
  if (maxAssignmentScore !== undefined) {
    updateData.maxAssignmentScore = sanitizeScore(maxAssignmentScore) ?? 0;
  }

  const updated = await prisma.scoreStructure.upsert({
    where: {
      classroomId_lessonNumber: {
        classroomId,
        lessonNumber,
      },
    },
    update: updateData,
    create: {
      classroomId,
      lessonNumber,
      lessonName: lessonName?.trim() || `สัปดาห์ที่ ${lessonNumber}`,
      assignmentTitle: assignmentTitle ? assignmentTitle.trim() : null,
      assignmentDesc: assignmentDesc ? assignmentDesc.trim() : null,
      dueDate: parsedDueDate ?? null,
      isPublished: isPublished ?? true,
      maxAssignmentScore: maxAssignmentScore !== undefined ? (sanitizeScore(maxAssignmentScore) ?? 10) : 10,
      maxPostTestScore: 10,
      hours: 4,
    },
  });

  invalidateCache(userCacheKey(user.id, 'assignments', classroomId));
  invalidateCache(userCacheKey(user.id, 'scores:structure', classroomId));
  invalidateCache(userCacheKey(user.id, 'scores:matrix', classroomId));
  invalidateCache(userCacheKey(user.id, 'grades:report', classroomId));

  return NextResponse.json({
    message: 'บันทึกข้อมูลชิ้นงานเรียบร้อย',
    data: {
      lesson_number: updated.lessonNumber,
      lesson_name: updated.lessonName,
      assignment_title: updated.assignmentTitle,
      assignment_desc: updated.assignmentDesc,
      due_date: updated.dueDate ? updated.dueDate.toISOString().split('T')[0] : null,
      is_published: updated.isPublished,
      max_assignment_score: updated.maxAssignmentScore != null ? Number(updated.maxAssignmentScore) : 0,
    },
  });
}, 'Failed to save assignment metadata');

/**
 * POST /api/assignments
 * Bulk or single submission status update for students in a classroom.
 */
export const POST = withAuth(async (request, user) => {
  const body = await request.json().catch(() => null);
  const validation = validateData(body, SaveAssignmentSubmissionsSchema);
  if (!validation.success) {
    return validation.response;
  }

  const { classroom_id: classroomId, submissions } = validation.data;

  const classroom = await prisma.classroom.findFirst({
    where: { id: classroomId, userId: user.id },
    select: { id: true },
  });
  if (!classroom) {
    return NextResponse.json({ message: 'Classroom not found or unauthorized' }, { status: 404 });
  }

  const studentIds = Array.from(new Set(submissions.map((s) => s.student_id)));
  const ownedStudents = await prisma.student.findMany({
    where: { id: { in: studentIds }, classroomId, userId: user.id },
    select: { id: true },
  });
  const ownedStudentIds = new Set(ownedStudents.map((s) => s.id));

  // Deduplicate by studentId + lessonNumber (keep latest)
  const dedupedMap = new Map<
    string,
    {
      studentId: number;
      lessonNumber: number;
      submissionStatus: SubmissionStatus;
      assignmentScore?: number | null;
      submissionNote?: string | null;
    }
  >();

  for (const item of submissions) {
    if (!ownedStudentIds.has(item.student_id)) continue;
    const key = `${item.student_id}_${item.lesson_number}`;
    dedupedMap.set(key, {
      studentId: item.student_id,
      lessonNumber: item.lesson_number,
      submissionStatus: item.submission_status as SubmissionStatus,
      assignmentScore: item.assignment_score !== undefined ? sanitizeScore(item.assignment_score) : undefined,
      submissionNote:
        item.submission_note !== undefined
          ? item.submission_note
            ? item.submission_note.trim()
            : null
          : undefined,
    });
  }

  if (dedupedMap.size === 0) {
    return NextResponse.json({ message: 'No valid submission records to update', updatedCount: 0 });
  }

  const lessonNums = Array.from(new Set(Array.from(dedupedMap.values()).map((d) => d.lessonNumber)));
  const existingRows = await prisma.studentScore.findMany({
    where: {
      classroomId,
      studentId: { in: Array.from(ownedStudentIds) },
      lessonNumber: { in: lessonNums },
    },
    select: {
      id: true,
      studentId: true,
      lessonNumber: true,
      assignmentScore: true,
      submissionStatus: true,
      submittedAt: true,
      submissionNote: true,
    },
  });

  const existingByKey = new Map(existingRows.map((r) => [`${r.studentId}_${r.lessonNumber}`, r]));
  const now = new Date();

  const creates: Array<{
    studentId: number;
    classroomId: number;
    lessonNumber: number;
    assignmentScore: number | null;
    postTestScore: number | null;
    submissionStatus: SubmissionStatus;
    submittedAt: Date | null;
    submissionNote: string | null;
  }> = [];

  const updates: Array<{
    id: number;
    submissionStatus?: SubmissionStatus;
    submittedAt?: Date | null;
    assignmentScore?: number | null;
    submissionNote?: string | null;
  }> = [];

  for (const [key, item] of dedupedMap.entries()) {
    const existing = existingByKey.get(key);
    const nextSubmittedAt =
      item.submissionStatus === 'submitted' || item.submissionStatus === 'late'
        ? existing?.submittedAt ?? now
        : null;

    if (existing) {
      let hasDiff = false;
      const upd: (typeof updates)[number] = { id: existing.id };

      if (existing.submissionStatus !== item.submissionStatus) {
        upd.submissionStatus = item.submissionStatus;
        upd.submittedAt = nextSubmittedAt;
        hasDiff = true;
      }

      if (item.assignmentScore !== undefined) {
        const curScore = existing.assignmentScore !== null ? Number(existing.assignmentScore) : null;
        if (curScore !== item.assignmentScore) {
          upd.assignmentScore = item.assignmentScore;
          hasDiff = true;
        }
      }

      if (item.submissionNote !== undefined && existing.submissionNote !== item.submissionNote) {
        upd.submissionNote = item.submissionNote;
        hasDiff = true;
      }

      if (hasDiff) {
        updates.push(upd);
      }
    } else {
      creates.push({
        studentId: item.studentId,
        classroomId,
        lessonNumber: item.lessonNumber,
        assignmentScore: item.assignmentScore ?? null,
        postTestScore: null,
        submissionStatus: item.submissionStatus,
        submittedAt: nextSubmittedAt,
        submissionNote: item.submissionNote ?? null,
      });
    }
  }

  if (creates.length > 0 || updates.length > 0) {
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
            batch.map(({ id, ...data }) =>
              tx.studentScore.update({
                where: { id },
                data,
              })
            )
          );
        }
      },
      { maxWait: 10000, timeout: 30000 }
    );
  }

  invalidateCache(userCacheKey(user.id, 'assignments', classroomId));
  invalidateCache(userCacheKey(user.id, 'scores:matrix', classroomId));
  invalidateCache(userCacheKey(user.id, 'grades:report', classroomId));
  invalidateCache(userCacheKey(user.id, 'dashboard'));

  return NextResponse.json({
    message: 'อัปเดตสถานะการส่งงานเรียบร้อย',
    updatedCount: creates.length + updates.length,
  });
}, 'Failed to update assignment submissions');

import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { withAuth } from '@/lib/apiHandler';
import { invalidateCache, userCacheKey } from '@/lib/cache';
import { normalizeGradeLevel, normalizeBranchDisplay } from '@/lib/studentSections';
import { persistAvatarDataUri } from '@/lib/avatarStorage';

export const POST = withAuth(async (request, user) => {

  const body = await request.json().catch(() => null);
  const students = body?.students;

  if (!students || !Array.isArray(students) || students.length === 0) {
    return NextResponse.json({ message: 'No students provided' }, { status: 400 });
  }

  interface StudentBulkInput {
    name: string;
    student_code?: string;
    grade_level?: string;
    branch?: string;
    email?: string;
    classroom_id?: number | string;
    avatar?: string;
  }

  const classroomIds = Array.from(
    new Set(
      (students as StudentBulkInput[])
        .map((s) => (s.classroom_id ? Number(s.classroom_id) : null))
        .filter((id): id is number => typeof id === 'number' && !isNaN(id) && id > 0)
    )
  );

  if (classroomIds.length > 0) {
    const ownedClassrooms = await prisma.classroom.findMany({
      where: { id: { in: classroomIds }, userId: user.id },
      select: { id: true },
    });
    const ownedSet = new Set(ownedClassrooms.map((c) => c.id));
    const hasUnauthorized = classroomIds.some((id) => !ownedSet.has(id));
    if (hasUnauthorized) {
      return NextResponse.json(
        { message: 'One or more classrooms not found or unauthorized' },
        { status: 403 }
      );
    }
  }

  const data = (students as StudentBulkInput[])
    .filter((s) => s && typeof s.name === 'string' && s.name.trim().length > 0)
    .map((s, idx) => ({
      userId: user.id,
      name: s.name.trim(),
      studentCode: s.student_code ? String(s.student_code).trim() : null,
      gradeLevel: s.grade_level ? normalizeGradeLevel(s.grade_level) || null : null,
      branch: s.branch ? normalizeBranchDisplay(s.branch) || null : null,
      email: s.email ? String(s.email).trim() : null,
      classroomId: s.classroom_id ? Number(s.classroom_id) : null,
      avatar: s.avatar ? persistAvatarDataUri(s.avatar, `student-bulk-${user.id}-${idx}`) : null,
    }));

  if (data.length === 0) {
    return NextResponse.json({ message: 'No valid student records provided' }, { status: 400 });
  }

  const result = await prisma.student.createMany({
    data,
  });

  invalidateCache(userCacheKey(user.id, 'students'));
  invalidateCache(userCacheKey(user.id, 'classrooms'));
  invalidateCache(userCacheKey(user.id, 'grades'));
  invalidateCache(userCacheKey(user.id, 'scores'));
  invalidateCache(userCacheKey(user.id, 'dashboard'));
  invalidateCache(userCacheKey(user.id, 'attendance'));

  return NextResponse.json({
    message: `นำเข้านักเรียนสำเร็จ ${result.count} คน`,
    count: result.count,
  }, { status: 201 });
}, 'Failed to bulk import students');

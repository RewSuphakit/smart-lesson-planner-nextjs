import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { withAuth } from '@/lib/apiHandler';
import { normalizeGradeLevel, normalizeBranchDisplay } from '@/lib/studentSections';
import { persistAvatarDataUri } from '@/lib/avatarStorage';
import { invalidateStudentCaches } from '@/lib/studentService';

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

  const data = (students as StudentBulkInput[])
    .filter((s) => s && typeof s.name === 'string' && s.name.trim().length > 0)
    .map((s) => ({
      userId: user.id,
      name: s.name.trim(),
      studentCode: s.student_code ? String(s.student_code).trim() : null,
      gradeLevel: s.grade_level ? normalizeGradeLevel(s.grade_level) || null : null,
      branch: s.branch ? normalizeBranchDisplay(s.branch) || null : null,
      email: s.email ? String(s.email).trim() : null,
      classroomId: s.classroom_id ? Number(s.classroom_id) : null,
      avatar: s.avatar ? persistAvatarDataUri(s.avatar, 'student', { isPrivate: true }) : null,
    }));

  if (data.length === 0) {
    return NextResponse.json({ message: 'No valid student records provided' }, { status: 400 });
  }

  const txResult = await prisma.$transaction(async (tx) => {
    if (classroomIds.length > 0) {
      const ownedClassrooms = await tx.classroom.findMany({
        where: { id: { in: classroomIds }, userId: user.id },
        select: { id: true },
      });
      const ownedSet = new Set(ownedClassrooms.map((c) => c.id));
      if (classroomIds.some((id) => !ownedSet.has(id))) {
        return { unauthorized: true as const, count: 0 };
      }
    }

    const created = await tx.student.createMany({ data });
    return { unauthorized: false as const, count: created.count };
  });

  if (txResult.unauthorized) {
    return NextResponse.json(
      { message: 'One or more classrooms not found or unauthorized' },
      { status: 403 }
    );
  }

  invalidateStudentCaches(user.id);

  return NextResponse.json(
    {
      message: `นำเข้านักเรียนสำเร็จ ${txResult.count} คน`,
      count: txResult.count,
    },
    { status: 201 }
  );
}, 'Failed to bulk import students');

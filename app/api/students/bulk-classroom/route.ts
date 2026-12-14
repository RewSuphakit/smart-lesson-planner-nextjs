import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { withAuth } from '@/lib/apiHandler';
import { invalidateStudentCaches } from '@/lib/studentService';

export const PUT = withAuth(async (request, user) => {
  const body = await request.json().catch(() => null);
  const { studentIds, classroomId } = body || {};

  if (!studentIds || !Array.isArray(studentIds) || studentIds.length === 0) {
    return NextResponse.json({ message: 'No students selected' }, { status: 400 });
  }

  const validStudentIds = Array.from(
    new Set(studentIds.map(Number).filter((id) => Number.isInteger(id) && id > 0))
  );
  if (validStudentIds.length === 0) {
    return NextResponse.json({ message: 'No valid student IDs provided' }, { status: 400 });
  }

  let resolvedClassroomId: number | null = null;
  if (classroomId !== undefined && classroomId !== null && classroomId !== '') {
    resolvedClassroomId = Number(classroomId);
    if (!Number.isInteger(resolvedClassroomId) || resolvedClassroomId <= 0) {
      return NextResponse.json({ message: 'Invalid target classroom ID' }, { status: 400 });
    }
  }

  const txResult = await prisma.$transaction(async (tx) => {
    if (resolvedClassroomId !== null) {
      const ownedClassroom = await tx.classroom.findFirst({
        where: { id: resolvedClassroomId, userId: user.id },
        select: { id: true },
      });
      if (!ownedClassroom) {
        return { unauthorized: true as const, count: 0 };
      }
    }

    const updateResult = await tx.student.updateMany({
      where: {
        id: { in: validStudentIds },
        userId: user.id,
      },
      data: {
        classroomId: resolvedClassroomId,
      },
    });
    return { unauthorized: false as const, count: updateResult.count };
  });

  if (txResult.unauthorized) {
    return NextResponse.json({ message: 'Target classroom not found or unauthorized' }, { status: 403 });
  }

  invalidateStudentCaches(user.id);

  return NextResponse.json({
    message: `ย้ายนักเรียนสำเร็จ ${txResult.count} คน`,
    count: txResult.count,
  });
}, 'Failed to update classrooms');

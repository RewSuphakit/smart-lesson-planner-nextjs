import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { withAuth } from '@/lib/apiHandler';
import { invalidateCache, userCacheKey } from '@/lib/cache';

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
    const ownedClassroom = await prisma.classroom.findFirst({
      where: { id: resolvedClassroomId, userId: user.id },
    });
    if (!ownedClassroom) {
      return NextResponse.json({ message: 'Target classroom not found or unauthorized' }, { status: 403 });
    }
  }

  // Verify students belong to user before updating
  const updateResult = await prisma.student.updateMany({
    where: {
      id: { in: validStudentIds },
      userId: user.id,
    },
    data: {
      classroomId: resolvedClassroomId,
    },
  });

  invalidateCache(userCacheKey(user.id, 'students'));
  invalidateCache(userCacheKey(user.id, 'grades'));
  invalidateCache(userCacheKey(user.id, 'scores'));
  invalidateCache(userCacheKey(user.id, 'classrooms'));
  invalidateCache(userCacheKey(user.id, 'dashboard'));
  invalidateCache(userCacheKey(user.id, 'attendance'));

  return NextResponse.json({
    message: `ย้ายนักเรียนสำเร็จ ${updateResult.count} คน`,
    count: updateResult.count
  });
}, 'Failed to update classrooms');

/**
 * LINE Student Bindings API (Teacher/Admin)
 *
 * GET  /api/line/bindings — List all student LINE bindings under this teacher
 * DELETE /api/line/bindings — Unbind specific student(s) by id or student_code
 *
 * Protected by requireAuth()
 */

import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth, AuthError, handleAuthError } from '@/lib/auth';

// GET — List student bindings
export async function GET(request: NextRequest) {
  try {
    const user = requireAuth(request);
    const { searchParams } = new URL(request.url);
    const classroomIdParam = searchParams.get('classroom_id');
    let parsedClassroomId: number | undefined;
    if (classroomIdParam !== null) {
      const n = Number(classroomIdParam);
      if (!Number.isInteger(n) || n <= 0) {
        return NextResponse.json({ message: 'classroom_id ไม่ถูกต้อง' }, { status: 400 });
      }
      parsedClassroomId = n;
    }

    // Get this teacher's students
    const teacherStudents = await prisma.student.findMany({
      where: {
        userId: user.id,
        ...(parsedClassroomId ? { classroomId: parsedClassroomId } : {}),
      },
      select: {
        id: true,
        name: true,
        studentCode: true,
        classroomId: true,
        classroom: {
          select: { id: true, name: true },
        },
      },
    });

    const studentCodes = Array.from(
      new Set(teacherStudents.map((s) => s.studentCode).filter((c): c is string => !!c))
    );
    const teacherClassroomIds = Array.from(
      new Set(teacherStudents.map((s) => s.classroomId).filter((id): id is number => typeof id === 'number'))
    );

    if (studentCodes.length === 0) {
      return NextResponse.json({ data: [] });
    }

    // Find bindings for these students scoped to this teacher's classrooms (or unbound classroomId)
    const bindings = await prisma.lineBinding.findMany({
      where: {
        studentCode: { in: studentCodes },
        OR: [
          ...(teacherClassroomIds.length > 0 ? [{ classroomId: { in: teacherClassroomIds } }] : []),
          { classroomId: null },
        ],
      },
      include: {
        classroom: {
          select: { id: true, name: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Map student details (prefer matching classroomId + studentCode, fallback to studentCode)
    const studentByClassAndCode = new Map<string, (typeof teacherStudents)[0]>();
    const studentByCode = new Map<string, (typeof teacherStudents)[0]>();
    for (const s of teacherStudents) {
      if (s.studentCode) {
        studentByCode.set(s.studentCode, s);
        if (s.classroomId) {
          studentByClassAndCode.set(`${s.classroomId}_${s.studentCode}`, s);
        }
      }
    }

    const data = bindings.map((b) => {
      const s =
        (b.classroomId ? studentByClassAndCode.get(`${b.classroomId}_${b.studentCode}`) : undefined) ||
        studentByCode.get(b.studentCode);
      const maskedLineUserId =
        b.lineUserId.length > 8
          ? `${b.lineUserId.slice(0, 4)}***${b.lineUserId.slice(-4)}`
          : '***';
      return {
        id: b.id,
        lineUserId: maskedLineUserId,
        studentCode: b.studentCode,
        studentName: s?.name || 'ไม่พบชื่อ',
        classroomId: b.classroomId || s?.classroomId || null,
        classroomName: b.classroom?.name || s?.classroom?.name || 'ไม่ได้ระบุ',
        createdAt: b.createdAt,
        updatedAt: b.updatedAt,
      };
    });

    return NextResponse.json({ data, count: data.length });
  } catch (error) {
    if (error instanceof AuthError) return handleAuthError();
    console.error('LINE bindings GET error:', error);
    return NextResponse.json({ message: 'เกิดข้อผิดพลาด' }, { status: 500 });
  }
}

// DELETE — Unbind student(s)
export async function DELETE(request: NextRequest) {
  try {
    const user = requireAuth(request);
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const studentCode = searchParams.get('student_code');
    const unbindAll = searchParams.get('all') === 'true';

    // Get this teacher's student codes and classroom IDs for authorization
    const teacherStudents = await prisma.student.findMany({
      where: { userId: user.id },
      select: { studentCode: true, classroomId: true },
    });

    const allowedCodes = new Set(
      teacherStudents.map((s) => s.studentCode).filter((c): c is string => !!c)
    );
    const teacherClassroomIds = Array.from(
      new Set(teacherStudents.map((s) => s.classroomId).filter((id): id is number => typeof id === 'number'))
    );
    const teacherScopeFilter = {
      OR: [
        ...(teacherClassroomIds.length > 0 ? [{ classroomId: { in: teacherClassroomIds } }] : []),
        { classroomId: null },
      ],
    };

    if (unbindAll) {
      // Unbind all students of this teacher
      const deleted = await prisma.lineBinding.deleteMany({
        where: {
          studentCode: { in: Array.from(allowedCodes) },
          ...teacherScopeFilter,
        },
      });

      return NextResponse.json({
        message: `ลบการผูกบัญชีทั้งหมดเรียบร้อย (${deleted.count} รายการ)`,
        count: deleted.count,
      });
    }

    if (studentCode) {
      if (!allowedCodes.has(studentCode)) {
        return NextResponse.json({ message: 'ไม่มีสิทธิ์จัดการนักเรียนคนนี้' }, { status: 403 });
      }

      const deleted = await prisma.lineBinding.deleteMany({
        where: {
          studentCode,
          ...teacherScopeFilter,
        },
      });

      return NextResponse.json({
        message: `ลบการผูกบัญชีของรหัส ${studentCode} เรียบร้อย`,
        count: deleted.count,
      });
    }

    if (id) {
      const bindingId = Number(id);
      if (!Number.isInteger(bindingId) || bindingId <= 0) {
        return NextResponse.json({ message: 'id ไม่ถูกต้อง' }, { status: 400 });
      }
      const binding = await prisma.lineBinding.findUnique({
        where: { id: bindingId },
      });

      if (!binding) {
        return NextResponse.json({ message: 'ไม่พบรายการผูกบัญชี' }, { status: 404 });
      }

      if (
        !allowedCodes.has(binding.studentCode) ||
        (binding.classroomId !== null && !teacherClassroomIds.includes(binding.classroomId))
      ) {
        return NextResponse.json({ message: 'ไม่มีสิทธิ์จัดการนักเรียนคนนี้' }, { status: 403 });
      }

      await prisma.lineBinding.delete({
        where: { id: bindingId },
      });

      return NextResponse.json({
        message: 'ลบการผูกบัญชีเรียบร้อย',
        id: bindingId,
      });
    }

    return NextResponse.json(
      { message: 'กรุณาระบุ id หรือ student_code ที่ต้องการลบ' },
      { status: 400 }
    );
  } catch (error) {
    if (error instanceof AuthError) return handleAuthError();
    console.error('LINE bindings DELETE error:', error);
    return NextResponse.json({ message: 'เกิดข้อผิดพลาด' }, { status: 500 });
  }
}

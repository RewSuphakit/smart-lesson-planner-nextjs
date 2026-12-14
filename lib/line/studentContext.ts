import prisma from '@/lib/prisma';
import { Prisma } from '@prisma/client';

type StudentWithClassroomSemester = Prisma.StudentGetPayload<{
  include: {
    classroom: {
      include: {
        semester: { select: { startDate: true } };
      };
    };
  };
}>;

export type ResolvedClassroom = NonNullable<StudentWithClassroomSemester['classroom']>;
export type ResolvedBinding = NonNullable<Awaited<ReturnType<typeof prisma.lineBinding.findFirst>>>;

export interface StudentContextResult {
  binding: ResolvedBinding | null;
  student: StudentWithClassroomSemester | null;
  classroom: ResolvedClassroom | null;
  errorMsg: string | null;
}

/**
 * Resolves the active LINE binding, student record, and classroom for a LINE user.
 * Automatically binds if the student is enrolled in only one classroom.
 */
export async function resolveStudentContext(
  lineUserId: string,
  _teacherUserId?: number
): Promise<StudentContextResult> {
  const binding = await prisma.lineBinding.findFirst({
    where: { lineUserId },
  });

  if (!binding) {
    return {
      binding: null,
      student: null,
      classroom: null,
      errorMsg: '❌ ยังไม่ได้ผูกบัญชี\nกรุณาพิมพ์ "ผูก <รหัสนักเรียน> <ชื่อหรือนามสกุล>" เพื่อเริ่มต้นใช้งาน',
    };
  }

  // Find all classrooms for this student across all teachers
  const students = await prisma.student.findMany({
    where: {
      studentCode: binding.studentCode,
      classroomId: { not: null },
    },
    include: {
      classroom: {
        include: {
          semester: { select: { startDate: true } },
        },
      },
    },
  });

  if (students.length === 0) {
    return {
      binding,
      student: null,
      classroom: null,
      errorMsg: '❌ ไม่พบข้อมูลในระบบ อาจถูกลบแล้ว\nลองพิมพ์ "ยกเลิก" แล้ว "ผูก" ใหม่',
    };
  }

  // If classroom already selected in binding
  if (binding.classroomId) {
    const matched = students.find((s) => s.classroomId === binding.classroomId);
    if (matched && matched.classroom) {
      if (!matched.classroom.isPortalEnabled) {
        const hasOtherOpen = students.some(
          (s) => s.classroomId !== matched.classroomId && s.classroom?.isPortalEnabled
        );
        return {
          binding,
          student: null,
          classroom: null,
          errorMsg:
            `🔒 รายวิชา "${matched.classroom.name}"\nครูผู้สอนปิดการเข้าดูชั่วคราวในขณะนี้` +
            (hasOtherOpen ? `\n\n💡 พิมพ์ "เปลี่ยนวิชา" เพื่อดูรายวิชาอื่นที่เปิดอยู่` : ''),
        };
      }
      return { binding, student: matched, classroom: matched.classroom, errorMsg: null };
    }
  }

  // If only one classroom, auto-bind and use it
  if (students.length === 1 && students[0].classroom) {
    await prisma.lineBinding.update({
      where: { id: binding.id },
      data: { classroomId: students[0].classroomId },
    });
    if (!students[0].classroom.isPortalEnabled) {
      return {
        binding,
        student: null,
        classroom: null,
        errorMsg: `🔒 รายวิชา "${students[0].classroom.name}"\nครูผู้สอนปิดการเข้าดูชั่วคราวในขณะนี้`,
      };
    }
    return { binding, student: students[0], classroom: students[0].classroom, errorMsg: null };
  }

  // Multiple classrooms, need selection
  return {
    binding,
    student: null,
    classroom: null,
    errorMsg: 'NEED_CLASSROOM',
  };
}

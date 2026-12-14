import prisma from '@/lib/prisma';
import { LineEvent, replyMessage, textMessage } from '@/lib/line';

/**
 * Handles LINE `postback` events (e.g., classroom selection).
 */
export async function handlePostbackEvent(
  event: LineEvent,
  lineUserId: string,
  accessToken: string,
  _teacherUserId: number
): Promise<void> {
  if (!event.replyToken || !event.postback?.data) return;

  const data = event.postback.data;
  const params = new URLSearchParams(data);
  const action = params.get('action');

  if (action === 'select_classroom') {
    const classroomId = parseInt(params.get('classroom_id') || '0', 10);
    if (!classroomId) return;

    const binding = await prisma.lineBinding.findFirst({
      where: { lineUserId },
    });

    if (!binding) {
      await replyMessage(
        event.replyToken,
        [textMessage('❌ ยังไม่ได้ผูกบัญชี กรุณาพิมพ์ "ผูก <รหัสนักเรียน> <ชื่อหรือนามสกุล>" ก่อน')],
        accessToken
      );
      return;
    }

    // Verify the classroom belongs to student (across any teacher)
    const student = await prisma.student.findFirst({
      where: {
        studentCode: binding.studentCode,
        classroomId,
      },
    });

    if (!student) {
      await replyMessage(
        event.replyToken,
        [textMessage('❌ ไม่พบวิชานี้ในข้อมูลของคุณ')],
        accessToken
      );
      return;
    }

    const classroom = await prisma.classroom.findUnique({
      where: { id: classroomId },
      select: {
        name: true,
        isPortalEnabled: true,
        user: { select: { name: true } },
      },
    });

    const teacherInfo = classroom?.user?.name ? `\n👨‍🏫 ผู้สอน: ${classroom.user.name}` : '';

    if (classroom && !classroom.isPortalEnabled) {
      await replyMessage(
        event.replyToken,
        [
          textMessage(
            `🔒 รายวิชา "${classroom.name}"${teacherInfo}\n` +
            `ครูผู้สอนปิดการเข้าดูชั่วคราว ยังไม่สามารถตรวจสอบคะแนนหรือเวลาเรียนได้ในขณะนี้`
          ),
        ],
        accessToken
      );
      return;
    }

    await prisma.lineBinding.update({
      where: { id: binding.id },
      data: { classroomId },
    });

    await replyMessage(
      event.replyToken,
      [
        textMessage(
          `✅ เลือกวิชา "${classroom?.name}" แล้ว${teacherInfo}\n\n` +
          `พิมพ์ "คะแนน" หรือ "เข้าเรียน" เพื่อดูข้อมูลวิชานี้\n` +
          `(หรือพิมพ์ "เปลี่ยนวิชา" เมื่อต้องการดูวิชาอื่น)`
        ),
      ],
      accessToken
    );
  }
}

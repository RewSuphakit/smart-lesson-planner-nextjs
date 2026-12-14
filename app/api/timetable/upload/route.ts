import { NextResponse } from 'next/server';
import { withAuth } from '@/lib/apiHandler';
import { protectRequest, aiLimiter } from '@/lib/arcjet';
import {
  processTimetableUpload,
  TimetableUploadError,
} from '@/lib/timetable/uploadParserService';

export const maxDuration = 60; // Allow up to 60 seconds on Vercel Serverless Function
export const dynamic = 'force-dynamic';

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

// Keeps its own try/catch inside the handler: parse/validation errors map to 4xx with the Thai message.
export const POST = withAuth(async (request, user) => {
  try {
    // Arcjet Rate Limiting & Bot/Abuse Protection for AI Quota (15 uploads / hour)
    const arcjetCheck = await protectRequest(request, aiLimiter, { userId: String(user.id) });
    if (!arcjetCheck.allowed) {
      return arcjetCheck.response!;
    }

    const formData = await request.formData();
    const file = formData.get('file') as File | null;

    if (!file) {
      return NextResponse.json({ message: 'กรุณาเลือกไฟล์' }, { status: 400 });
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json({ message: 'ขนาดไฟล์เกินกำหนด (สูงสุดไม่เกิน 5MB)' }, { status: 413 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const result = await processTimetableUpload({
      userId: user.id,
      fileName: file.name,
      mimeType: file.type,
      buffer,
      timetableName: (formData.get('timetable_name') as string) || 'ตารางสอน',
      semester: (formData.get('semester') as string) || null,
      semesterIdInput: formData.get('semester_id') as string | null,
      replace: formData.get('replace') === 'true',
    });

    const conflictNote =
      result.conflicts.length > 0
        ? ` (พบคาบเรียนซ้อนกัน ${result.conflicts.length} จุด)`
        : '';

    return NextResponse.json(
      {
        message: `นำเข้าตารางสอนสำเร็จ ${result.count} รายการ${conflictNote}`,
        data: {
          count: result.count,
          conflicts: result.conflicts,
        },
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    console.error('Timetable upload error:', error);
    if (error instanceof TimetableUploadError) {
      return NextResponse.json({ message: error.message }, { status: error.status });
    }
    const msg = error instanceof Error ? error.message : 'อัพโหลดไม่สำเร็จ';
    const isUserError =
      msg.includes('CSV') ||
      msg.includes('Excel') ||
      msg.includes('header') ||
      msg.includes('คอลัมน์') ||
      msg.includes('ไม่พบข้อมูล') ||
      msg.includes('รูปแบบข้อมูล') ||
      msg.includes('GEMINI_API_KEY') ||
      msg.includes('API Key') ||
      msg.includes('AI ไม่สามารถวิเคราะห์') ||
      msg.includes('Google Gemini API');
    return NextResponse.json({ message: msg }, { status: isUserError ? 400 : 500 });
  }
});

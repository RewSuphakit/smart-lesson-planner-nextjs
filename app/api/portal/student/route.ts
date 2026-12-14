import { NextRequest, NextResponse } from 'next/server';
import { protectRequest, portalLimiter } from '@/lib/arcjet';
import { generatePortalSession, verifyPortalSession, getAuthUser } from '@/lib/auth';
import {
  lookupStudentPortalData,
  updatePortalStudentAvatar,
} from '@/lib/studentPortalService';

function setPortalSessionCookie(response: NextResponse, code: string, studentIds: number[]) {
  response.cookies.set({
    name: 'portal_session',
    value: generatePortalSession(code, studentIds),
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 3600,
  });
}

// GET is disabled so student codes and names are never transmitted in URL query strings / server access logs
export async function GET() {
  return NextResponse.json(
    { message: 'กรุณาใช้คำขอแบบ POST เพื่อตรวจสอบข้อมูลนักเรียน' },
    { status: 405 }
  );
}

// DELETE clears the student portal session cookie when the user resets / logs out of the portal
export async function DELETE() {
  const response = NextResponse.json({ status: 'ok', message: 'ออกจากระบบพอร์ทัลเรียบร้อย' });
  response.cookies.set({
    name: 'portal_session',
    value: '',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
    expires: new Date(0),
  });
  return response;
}

export async function POST(request: NextRequest) {
  try {
    // Arcjet Rate Limiting & Bot Protection against student ID scraping / enumeration
    const arcjetCheck = await protectRequest(request, portalLimiter);
    if (!arcjetCheck.allowed) {
      return arcjetCheck.response!;
    }

    const body = await request.json().catch(() => null);
    const code = typeof body?.code === 'string' ? body.code.trim() : '';
    const verifyName = typeof body?.verify_name === 'string' ? body.verify_name.trim() : '';
    const classroomIdParam = body?.classroom_id ?? null;

    if (!code) {
      return NextResponse.json(
        { message: 'กรุณาระบุรหัสประจำตัวนักเรียน (code)' },
        { status: 400 }
      );
    }

    const portalSessionCookie = request.cookies.get('portal_session')?.value;
    const existingSession = portalSessionCookie ? verifyPortalSession(portalSessionCookie) : null;

    const result = await lookupStudentPortalData({
      code,
      verifyName,
      classroomIdParam,
      existingSession,
    });

    const response = NextResponse.json(result.body, { status: result.status });
    if (result.outcome !== 'error') {
      setPortalSessionCookie(
        response,
        result.sessionPayload.code,
        result.sessionPayload.verifiedStudentIds
      );
    }

    return response;
  } catch (error) {
    console.error('Portal student error:', error);
    return NextResponse.json(
      { message: 'เกิดข้อผิดพลาดในการดึงข้อมูลนักเรียน' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const arcjetCheck = await protectRequest(request, portalLimiter);
    if (!arcjetCheck.allowed) {
      return arcjetCheck.response!;
    }

    // Security Verification FIRST (before any DB lookup) to prevent studentCode enumeration via 404 vs 403
    const portalSessionCookie = request.cookies.get('portal_session')?.value;
    const verifiedSession = portalSessionCookie ? verifyPortalSession(portalSessionCookie) : null;
    const authUser = getAuthUser(request);

    const hasValidPortalSession = Boolean(
      verifiedSession && verifiedSession.studentIds && verifiedSession.studentIds.length > 0
    );

    if (!hasValidPortalSession && !authUser) {
      return NextResponse.json(
        { message: 'ไม่ได้รับอนุญาตให้แก้ไขข้อมูลนักเรียน กรุณาเปิดดูข้อมูลผ่านพอร์ทัลก่อนทำรายการ' },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => null);
    const studentCode = typeof body?.student_code === 'string' ? body.student_code.trim() : '';
    if (!studentCode) {
      return NextResponse.json(
        { message: 'กรุณาระบุรหัสประจำตัวนักเรียน (student_code)' },
        { status: 400 }
      );
    }

    const result = await updatePortalStudentAvatar({
      studentCode,
      removeAvatar: body?.remove_avatar === true,
      rawAvatarInput: body?.avatar,
      verifiedSession,
      authUserId: authUser?.id ?? null,
    });

    if (!result.success) {
      return NextResponse.json({ message: result.message }, { status: result.status });
    }

    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    console.error('Portal student avatar update error:', error);
    return NextResponse.json(
      { message: 'เกิดข้อผิดพลาดในการอัพเดทรูปโปรไฟล์' },
      { status: 500 }
    );
  }
}

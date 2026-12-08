import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { generateToken, setAuthCookie, maskEmail } from '@/lib/auth';
import { protectRequest, authLimiter } from '@/lib/arcjet';
import { verifyOtp } from '@/lib/email';
import { invalidateCache, userCacheKey } from '@/lib/cache';

export async function POST(request: NextRequest) {
  try {
    // Arcjet Rate Limiting & Protection against OTP brute-forcing (5 attempts / 15 mins)
    const arcjetCheck = await protectRequest(request, authLimiter);
    if (!arcjetCheck.allowed) {
      return arcjetCheck.response!;
    }

    const body = await request.json();
    const { email, code } = body;

    if (!email || !code) {
      return NextResponse.json(
        { message: 'กรุณาระบุอีเมลและรหัสยืนยัน 6 หลัก' },
        { status: 400 }
      );
    }

    const lowerEmail = String(email).toLowerCase().trim();
    const cleanCode = String(code).trim();

    const user = await prisma.user.findUnique({ where: { email: lowerEmail } });
    if (!user) {
      return NextResponse.json({ message: 'ไม่พบบัญชีผู้ใช้งานนี้' }, { status: 404 });
    }

    if (user.emailVerified) {
      return NextResponse.json({ message: 'อีเมลนี้ได้รับการยืนยันเรียบร้อยแล้ว สามารถเข้าสู่ระบบได้ทันที' }, { status: 400 });
    }

    if (user.pendingEmail && user.pendingEmail.toLowerCase() !== lowerEmail) {
      return NextResponse.json(
        { message: 'บัญชีนี้มีคำขอเปลี่ยนอีเมลค้างอยู่ กรุณายืนยันรหัสกับอีเมลใหม่ หรือกดขอรหัสยืนยันใหม่อีกครั้ง' },
        { status: 400 }
      );
    }

    const currentAttempts = (user as { verificationAttempts?: number }).verificationAttempts ?? 0;
    const MAX_VERIFY_ATTEMPTS = 5;

    if (currentAttempts >= MAX_VERIFY_ATTEMPTS) {
      await prisma.user.update({
        where: { id: user.id },
        data: {
          verificationCode: null,
          verificationCodeExpiry: null,
          verificationAttempts: 0,
        },
      });
      return NextResponse.json(
        { message: 'คุณกรอกรหัสยืนยันผิดเกินจำนวนครั้งที่กำหนด รหัสถูกยกเลิกแล้ว กรุณากดขอรหัสใหม่' },
        { status: 400 }
      );
    }

    if (!user.verificationCode || !verifyOtp(cleanCode, user.verificationCode)) {
      const newAttempts = currentAttempts + 1;
      if (newAttempts >= MAX_VERIFY_ATTEMPTS) {
        await prisma.user.update({
          where: { id: user.id },
          data: {
            verificationCode: null,
            verificationCodeExpiry: null,
            verificationAttempts: 0,
          },
        });
        return NextResponse.json(
          { message: 'คุณกรอกรหัสยืนยันผิดเกินจำนวนครั้งที่กำหนด (5 ครั้ง) รหัสถูกยกเลิกแล้ว กรุณากดขอรหัสใหม่' },
          { status: 400 }
        );
      }

      await prisma.user.update({
        where: { id: user.id },
        data: { verificationAttempts: newAttempts },
      });

      const remaining = MAX_VERIFY_ATTEMPTS - newAttempts;
      return NextResponse.json(
        { message: `รหัสยืนยันไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง (เหลือโอกาสอีก ${remaining} ครั้ง)` },
        { status: 400 }
      );
    }

    if (!user.verificationCodeExpiry || user.verificationCodeExpiry < new Date()) {
      return NextResponse.json({ message: 'รหัสยืนยันหมดอายุแล้ว กรุณากดส่งรหัสใหม่อีกครั้ง' }, { status: 400 });
    }

    // Activate user and clear verification code
    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerified: true,
        pendingEmail: null,
        verificationCode: null,
        verificationCodeExpiry: null,
        verificationAttempts: 0,
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        avatar: true,
      },
    });

    const token = generateToken(updatedUser);
    invalidateCache(userCacheKey(updatedUser.id, 'profile'));

    const response = NextResponse.json({
      message: 'ยืนยันอีเมลและเปิดใช้งานบัญชีสำเร็จ!',
      token,
      user: { ...updatedUser, email: maskEmail(updatedUser.email) },
    });

    setAuthCookie(response, token);
    return response;
  } catch (error) {
    console.error('Verify email error:', error);
    return NextResponse.json({ message: 'การยืนยันอีเมลล้มเหลว กรุณาลองใหม่อีกครั้ง' }, { status: 500 });
  }
}

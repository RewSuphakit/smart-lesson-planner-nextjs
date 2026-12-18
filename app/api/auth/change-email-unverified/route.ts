import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import prisma from '@/lib/prisma';
import { getAuthUser } from '@/lib/auth';
import { generateOtpCode, sendEmailChangeOtpEmail, hashOtp } from '@/lib/email';
import { protectRequest, authLimiter } from '@/lib/arcjet';

export async function POST(request: NextRequest) {
  try {
    const arcjetCheck = await protectRequest(request, authLimiter);
    if (!arcjetCheck.allowed) {
      return arcjetCheck.response!;
    }

    const body = await request.json().catch(() => null);
    const { currentEmail, newEmail, password } = body || {};

    if (!currentEmail || !newEmail) {
      return NextResponse.json(
        { message: 'กรุณาระบุอีเมลปัจจุบันและอีเมลใหม่' },
        { status: 400 }
      );
    }

    const cleanCurrent = String(currentEmail).trim().toLowerCase();
    const cleanNew = String(newEmail).trim().toLowerCase();

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanNew)) {
      return NextResponse.json(
        { message: 'รูปแบบอีเมลใหม่ไม่ถูกต้อง' },
        { status: 400 }
      );
    }

    if (cleanCurrent === cleanNew) {
      return NextResponse.json(
        { message: 'อีเมลใหม่ตรงกับอีเมลเดิมของคุณแล้ว' },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email: cleanCurrent },
      select: {
        id: true,
        email: true,
        name: true,
        password: true,
        emailVerified: true,
        verificationCodeExpiry: true,
      },
    });

    const authUser = getAuthUser(request);
    const isOwnerSession = Boolean(authUser && user && authUser.id === user.id);

    if (!isOwnerSession) {
      if (typeof password !== 'string' || !password) {
        return NextResponse.json(
          { message: 'กรุณาระบุรหัสผ่านเพื่อยืนยันตัวตนก่อนเปลี่ยนอีเมล' },
          { status: 401 }
        );
      }
      if (!user || !user.password) {
        return NextResponse.json(
          { message: 'อีเมลปัจจุบันหรือรหัสผ่านไม่ถูกต้อง' },
          { status: 401 }
        );
      }
      const isPasswordValid = await bcrypt.compare(password, user.password);
      if (!isPasswordValid) {
        return NextResponse.json(
          { message: 'อีเมลปัจจุบันหรือรหัสผ่านไม่ถูกต้อง' },
          { status: 401 }
        );
      }
    }

    if (!user) {
      return NextResponse.json(
        { message: 'ไม่พบบัญชีผู้ใช้งานนี้ในระบบ' },
        { status: 404 }
      );
    }

    // Rate limiting: 60s cooldown between OTP requests
    if (user.verificationCodeExpiry) {
      const remainingMs = user.verificationCodeExpiry.getTime() - Date.now();
      if (remainingMs > 14 * 60 * 1000) {
        const waitSec = Math.ceil((remainingMs - 14 * 60 * 1000) / 1000);
        return NextResponse.json(
          { message: `กรุณารออีก ${waitSec} วินาทีก่อนกดขอรหัสใหม่` },
          { status: 429 }
        );
      }
    }

    if (user.emailVerified) {
      return NextResponse.json(
        { message: 'บัญชีนี้ได้รับการยืนยันเรียบร้อยแล้ว สามารถเข้าสู่ระบบได้ทันที' },
        { status: 400 }
      );
    }

    // Check collision with another user
    const existing = await prisma.user.findUnique({
      where: { email: cleanNew },
      select: { id: true, emailVerified: true },
    });

    if (existing && existing.id !== user.id) {
      if (existing.emailVerified) {
        return NextResponse.json(
          { message: 'อีเมลนี้ถูกใช้งานโดยบัญชีอื่นแล้ว กรุณาใช้อีเมลอื่น' },
          { status: 400 }
        );
      }
      // Note: Do not delete unverified accounts here at request time (prevents DoS/takeover).
      // If the requester truly owns the email, they will prove ownership with the OTP in verify/route.ts.
    }

    // Generate 6-digit OTP
    const otp = generateOtpCode();
    const expiry = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes

    await prisma.user.update({
      where: { id: user.id },
      data: {
        pendingEmail: cleanNew,
        verificationCode: hashOtp(otp),
        verificationCodeExpiry: expiry,
        verificationAttempts: 0,
      },
    });

    // Send OTP to new real email
    const emailResult = await sendEmailChangeOtpEmail(cleanNew, user.name, otp);

    return NextResponse.json({
      message: 'รหัสยืนยัน OTP ได้ถูกส่งไปยังอีเมลใหม่เรียบร้อยแล้ว กรุณาตรวจสอบกล่องจดหมาย',
      newEmail: cleanNew,
      isDevMode: emailResult.isDevMode,
      devCode: process.env.NODE_ENV !== 'production' && emailResult.isDevMode ? otp : undefined,
    });
  } catch (error) {
    console.error('Change unverified email request error:', error);
    return NextResponse.json(
      { message: 'เกิดข้อผิดพลาดในการส่งรหัสยืนยัน กรุณาลองใหม่อีกครั้ง' },
      { status: 500 }
    );
  }
}

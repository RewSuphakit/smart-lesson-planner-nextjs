import { NextRequest, NextResponse } from 'next/server';
import { OAuth2Client } from 'google-auth-library';
import prisma, { withDbRetry } from '@/lib/prisma';
import { generateToken, setAuthCookie, maskEmail } from '@/lib/auth';
import { protectRequest, authLimiter } from '@/lib/arcjet';
import { invalidateCache, userCacheKey } from '@/lib/cache';

function cleanString(str?: string | null): string {
  if (!str) return '';
  return str.trim().replace(/^["']|["']$/g, '').replace(/\r/g, '').trim();
}

export async function GET() {
  const clientId = cleanString(process.env.GOOGLE_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID);
  return NextResponse.json({ clientId });
}

export async function POST(request: NextRequest) {
  try {
    const arcjetCheck = await protectRequest(request, authLimiter);
    if (!arcjetCheck.allowed) {
      return arcjetCheck.response!;
    }

    const cleanClientId = cleanString(process.env.GOOGLE_CLIENT_ID);
    const cleanPublicClientId = cleanString(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID);

    if (!cleanClientId && !cleanPublicClientId) {
      return NextResponse.json(
        { message: 'ระบบยังไม่ได้ตั้งค่า GOOGLE_CLIENT_ID ในระบบ' },
        { status: 500 }
      );
    }

    const { credential } = await request.json();
    if (!credential) {
      return NextResponse.json({ message: 'Missing credential' }, { status: 400 });
    }

    // Extract aud from token for diagnostics
    let tokenAud: string | undefined;
    try {
      const parts = credential.split('.');
      if (parts.length === 3) {
        const decoded = JSON.parse(Buffer.from(parts[1], 'base64').toString('utf-8'));
        tokenAud = decoded.aud;
      }
    } catch {
      // Ignore
    }

    const validAudiences = Array.from(
      new Set([cleanClientId, cleanPublicClientId].filter(Boolean))
    );

    console.log('[Google Auth] Token aud:', tokenAud, 'Valid audiences:', validAudiences);

    // If tokenAud exists and matches either ID, ensure it is considered valid
    const targetAudience = validAudiences.length === 1 ? validAudiences[0] : validAudiences;
    const googleClient = new OAuth2Client(cleanClientId || cleanPublicClientId);

    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: targetAudience,
    });

    const payload = ticket.getPayload();
    if (!payload) {
      return NextResponse.json({ message: 'Invalid Google token' }, { status: 400 });
    }

    const { sub: googleId, email, name, picture, email_verified } = payload;
    if (!email) {
      return NextResponse.json({ message: 'Email not provided by Google account' }, { status: 400 });
    }
    if (!email_verified) {
      return NextResponse.json(
        { message: 'อีเมลบัญชี Google ของคุณยังไม่ได้รับการยืนยันตัวตน กรุณายืนยันกับ Google ก่อนเข้าสู่ระบบ' },
        { status: 400 }
      );
    }
    const cleanEmail = email.toLowerCase().trim();

    let user = await withDbRetry(() => prisma.user.findUnique({ where: { googleId } }));

    if (!user) {
      const existingByEmail = await withDbRetry(() => prisma.user.findUnique({ where: { email: cleanEmail } }));
      if (existingByEmail) {
        // Link Google ID to existing user account and ensure email is verified.
        // If the existing account was unverified, clear its password to prevent pre-account takeover.
        user = await withDbRetry(() =>
          prisma.user.update({
            where: { id: existingByEmail.id },
            data: {
              googleId,
              avatar: existingByEmail.avatar || picture,
              emailVerified: true,
              ...(existingByEmail.emailVerified ? {} : { password: null }),
            },
          })
        );
      } else {
        user = await withDbRetry(() =>
          prisma.user.create({
            data: {
              email: cleanEmail,
              name: name || 'User',
              googleId,
              avatar: picture,
              role: 'teacher',
              emailVerified: true,
            },
          })
        );
      }
    } else {
      const existingUser = user;
      const shouldUpdateAvatar = Boolean(picture && (!existingUser.avatar || existingUser.avatar.includes('googleusercontent.com')));
      if (shouldUpdateAvatar || !existingUser.emailVerified) {
        user = await withDbRetry(() =>
          prisma.user.update({
            where: { id: existingUser.id },
            data: {
              ...(shouldUpdateAvatar ? { avatar: picture } : {}),
              emailVerified: true,
            },
          })
        );
      }
    }

    if (!user) {
      return NextResponse.json({ message: 'User not found or creation failed' }, { status: 500 });
    }

    const token = generateToken(user, undefined, 'google');
    invalidateCache(userCacheKey(user.id, 'profile'));

    const response = NextResponse.json({
      message: 'Google login successful',
      token,
      user: { id: user.id, email: maskEmail(user.email), name: user.name, role: user.role, avatar: user.avatar },
    });

    setAuthCookie(response, token);
    return response;
  } catch (error) {
    console.error('Google login error:', error);
    return NextResponse.json({ message: 'Google authentication failed' }, { status: 500 });
  }
}

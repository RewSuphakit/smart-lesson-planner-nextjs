import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// Paths that do not require authentication
const PUBLIC_PATHS = [
  '/login',
  '/register',
  '/verify-email',
  '/forgot-password',
  '/portal',
  '/404',
  '/manifest.webmanifest',
  '/manifest.json',
  '/sw.js',
  '/robots.txt',
  '/sitemap.xml',
  '/api/portal',
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/google',
  '/api/auth/verify-email',
  '/api/auth/resend-code',
  '/api/auth/change-email-unverified',
  '/api/auth/forgot-password',
  '/api/auth/reset-password',
  '/api/line/webhook',
  '/api/health',
];

import crypto from 'crypto';

// Helper to cryptographically verify JWT token signature and expiration
function isValidJwt(token: string): boolean {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const [headerB64, payloadB64, signatureB64] = parts;

    // 1. Fail-closed: Secret must be set
    const secret = process.env.JWT_SECRET;
    if (!secret || typeof secret !== 'string' || !secret.trim()) {
      return false;
    }

    // 2. Verify algorithm (only HS256 allowed)
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf-8'));
    if (!header || typeof header !== 'object' || header.alg !== 'HS256') {
      return false;
    }

    // 3. Verify payload claims & expiration (reject portal_session tokens)
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8'));
    if (
      !payload ||
      typeof payload !== 'object' ||
      payload.type === 'portal_session' ||
      typeof payload.id !== 'number' ||
      !Number.isInteger(payload.id) ||
      payload.id <= 0
    ) {
      return false;
    }
    if (payload.exp && Date.now() >= payload.exp * 1000) return false;

    // 4. Cryptographically verify signature
    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(`${headerB64}.${payloadB64}`)
      .digest('base64url');

    const sigBuffer = Buffer.from(signatureB64);
    const expectedBuffer = Buffer.from(expectedSignature);
    if (sigBuffer.length !== expectedBuffer.length) return false;
    if (!crypto.timingSafeEqual(sigBuffer, expectedBuffer)) return false;

    return true;
  } catch {
    return false;
  }
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isPublicPath = PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
  const rawToken = request.cookies.get('token')?.value;
  const hasExpiredOrInvalidToken = Boolean(rawToken && !isValidJwt(rawToken));
  const isValidToken = Boolean(rawToken && !hasExpiredOrInvalidToken);

  // Block direct unauthenticated access to any legacy student avatar files left in /public/uploads/avatars/
  if (
    (pathname.startsWith('/uploads/avatars/portal-') || pathname.startsWith('/uploads/avatars/student-')) &&
    !isValidToken
  ) {
    return NextResponse.json({ message: 'Unauthorized' }, { status: 403 });
  }

  // Allow public static assets, PWA manifest, service worker, and next internal requests
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/favicon.ico') ||
    pathname.startsWith('/uploads') ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/manifest.json' ||
    pathname === '/sw.js' ||
    pathname === '/robots.txt' ||
    pathname === '/sitemap.xml' ||
    (!pathname.startsWith('/api/') && /\.(?:png|jpg|jpeg|gif|webp|avif|svg|ico|webmanifest|json|js|map)$/i.test(pathname))
  ) {
    return NextResponse.next();
  }

  // If user is not authenticated (missing or expired token) and tries to access protected web pages
  if (!isValidToken && !isPublicPath && !pathname.startsWith('/api/')) {
    const response = NextResponse.redirect(new URL('/login', request.url));
    if (hasExpiredOrInvalidToken) {
      response.cookies.set('token', '', { maxAge: 0, path: '/' });
    }
    return response;
  }

  const response = NextResponse.next();
  // Clean up dead/expired auth cookie on public routes or API routes without redirecting
  if (hasExpiredOrInvalidToken) {
    response.cookies.set('token', '', { maxAge: 0, path: '/' });
  }
  // Allow Google OAuth / GSI popup postMessage communication on auth pages
  if (pathname === '/login' || pathname === '/register' || pathname.startsWith('/api/auth/')) {
    response.headers.set('Cross-Origin-Opener-Policy', 'unsafe-none');
  } else {
    response.headers.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  }
  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico, manifest.webmanifest, manifest.json, sw.js, robots.txt, sitemap.xml
     */
    '/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|manifest.json|sw.js|robots.txt|sitemap.xml).*)',
  ],
};

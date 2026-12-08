import { describe, it, expect, beforeAll } from 'vitest';
import jwt from 'jsonwebtoken';
import { maskEmail, generateToken, verifyToken, generatePortalSession } from '@/lib/auth';

describe('auth email masking and JWT privacy', () => {
  beforeAll(() => {
    process.env.JWT_SECRET = 'test-secret-key-for-unit-tests';
  });

  describe('maskEmail', () => {
    it('masks standard email keeping first 2 and last 1 chars of local part', () => {
      expect(maskEmail('rewkisuphakit44@gmail.com')).toBe('re***4@gmail.com');
    });

    it('masks 3-4 char local part keeping first and last char', () => {
      expect(maskEmail('john@example.com')).toBe('j***n@example.com');
      expect(maskEmail('amy@example.com')).toBe('a***y@example.com');
    });

    it('masks 1-2 char local part keeping first char', () => {
      expect(maskEmail('ab@x.co')).toBe('a***@x.co');
      expect(maskEmail('a@x.co')).toBe('a***@x.co');
    });

    it('returns *** for malformed or empty input', () => {
      expect(maskEmail('')).toBe('***');
      expect(maskEmail('not-an-email')).toBe('***');
      expect(maskEmail('@gmail.com')).toBe('***');
    });
  });

  describe('JWT token without email PII', () => {
    it('omits email from signed JWT payload and verifies cleanly', () => {
      const token = generateToken({ id: 42, email: 'secret@example.com', role: 'teacher' }, true, 'google');
      const rawDecoded = jwt.decode(token) as Record<string, unknown>;

      expect(rawDecoded.id).toBe(42);
      expect(rawDecoded.role).toBe('teacher');
      expect(rawDecoded.authMethod).toBe('google');
      expect(rawDecoded.email).toBeUndefined();

      const verified = verifyToken(token);
      expect(verified.id).toBe(42);
      expect(verified.role).toBe('teacher');
      expect(verified.authMethod).toBe('google');
    });

    it('rejects portal_session tokens in verifyToken', () => {
      const portalToken = generatePortalSession('6701', [1]);
      expect(() => verifyToken(portalToken)).toThrow('Invalid authentication token');
    });
  });
});

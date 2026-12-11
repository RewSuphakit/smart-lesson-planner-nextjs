import { describe, it, expect, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  stripThaiNamePrefix,
  isValidStudentVerifyInput,
  matchesStudentNameVerification,
} from '@/lib/studentVerification';
import {
  isStoredLocalAvatar,
  persistAvatarDataUri,
  readAvatarBinary,
  removeAvatarFileIfLocal,
  resolveStudentAvatarUrl,
} from '@/lib/avatarStorage';

// Minimal valid 1x1 transparent PNG data URI for disk storage verification
const SAMPLE_PNG_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

describe('studentVerification PDPA guards', () => {
  it('strips Thai honorific prefixes and normalizes spacing', () => {
    expect(stripThaiNamePrefix('นาย สมชาย   ใจดี')).toBe('สมชาย ใจดี');
    expect(stripThaiNamePrefix('นางสาวสมหญิง รักเรียน')).toBe('สมหญิง รักเรียน');
    expect(stripThaiNamePrefix('ด.ช.มานะ อดทน')).toBe('มานะ อดทน');
  });

  it('validates minimum length after stripping honorifics', () => {
    expect(isValidStudentVerifyInput('นาย ก')).toBe(false);
    expect(isValidStudentVerifyInput('นาย เอ')).toBe(true);
    expect(isValidStudentVerifyInput('สมชาย')).toBe(true);
  });

  it('matches full name or exact first/last name tokens', () => {
    expect(matchesStudentNameVerification('นายสมชาย ใจดีมาก', 'สมชาย ใจดีมาก')).toBe(true);
    expect(matchesStudentNameVerification('นายสมชาย ใจดีมาก', 'สมชาย')).toBe(true);
    expect(matchesStudentNameVerification('นายสมชาย ใจดีมาก', 'ใจดีมาก')).toBe(true);
    expect(matchesStudentNameVerification('นางสาวเอ รักเรียน', 'เอ')).toBe(true);
  });

  it('rejects short partial prefixes (< 5 chars) to prevent brute-force guessing', () => {
    expect(matchesStudentNameVerification('นายณัฐวุฒิ สุขสันต์', 'ณัฐ')).toBe(false);
    expect(matchesStudentNameVerification('นายณัฐวุฒิ สุขสันต์', 'ณัฐว')).toBe(false);
    expect(matchesStudentNameVerification('นายณัฐวุฒิ สุขสันต์', 'สุข')).toBe(false);
    expect(matchesStudentNameVerification('นายณัฐวุฒิ สุขสันต์', 'ณัฐวุ')).toBe(true);
  });
});

describe('private student avatar storage', () => {
  const createdRefs: string[] = [];

  afterEach(() => {
    for (const ref of createdRefs.splice(0, createdRefs.length)) {
      removeAvatarFileIfLocal(ref);
    }
  });

  it('stores private avatars outside /public with opaque non-PII filenames', () => {
    const ref = persistAvatarDataUri(SAMPLE_PNG_DATA_URI, 'portal-68219090020', {
      isPrivate: true,
    });
    expect(ref).toBeTruthy();
    expect(ref!.startsWith('private-avatar:')).toBe(true);
    expect(ref!).not.toContain('68219090020');
    expect(isStoredLocalAvatar(ref)).toBe(true);
    createdRefs.push(ref!);

    const fileName = ref!.slice('private-avatar:'.length);
    const publicPath = path.join(process.cwd(), 'public', 'uploads', 'avatars', fileName);
    const privatePath = path.join(process.cwd(), '.data', 'private-avatars', fileName);

    expect(fs.existsSync(publicPath)).toBe(false);
    expect(fs.existsSync(privatePath)).toBe(true);

    const url = resolveStudentAvatarUrl(99, ref, new Date(1700000000000));
    expect(url).toBe('/api/students/99/avatar?v=1700000000000');

    const bin = readAvatarBinary(ref);
    expect(bin).not.toBeNull();
    expect(bin!.contentType).toBe('image/png');

    removeAvatarFileIfLocal(ref);
    expect(fs.existsSync(privatePath)).toBe(false);
  });
});

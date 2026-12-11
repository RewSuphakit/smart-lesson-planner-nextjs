/**
 * Avatar File Storage Utility
 *
 * Stores user/teacher avatars under `/public/uploads/avatars` and stores
 * student avatars privately outside `/public` (under `.data/private-avatars`)
 * so student images and identifiers are never exposed as public static files.
 *
 * - Keeps database rows tiny (~45 bytes path/reference instead of 50KB-150KB Base64 blobs)
 * - Gracefully falls back to storing Base64 data URLs when running on read-only
 *   serverless filesystems (e.g., Vercel / AWS Lambda)
 * - Supports reading & deleting both private student avatars and legacy `/uploads/avatars/` paths
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const DATA_URI_REGEX = /^data:(image\/(webp|jpeg|png|gif));base64,([A-Za-z0-9+/=]+)$/;
const AVATAR_UPLOAD_REL_DIR = '/uploads/avatars';
const PRIVATE_AVATAR_PREFIX = 'private-avatar:';

function getAvatarDir(): string {
  return path.join(process.cwd(), 'public', 'uploads', 'avatars');
}

function getPrivateAvatarDir(): string {
  return path.join(process.cwd(), '.data', 'private-avatars');
}

function isServerlessReadOnlyFs(): boolean {
  return !!process.env.VERCEL || !!process.env.AWS_LAMBDA_FUNCTION_NAME;
}

/**
 * Returns true if the stored avatar value references a locally persisted disk file
 * (either private `.data/private-avatars` or legacy `/uploads/avatars/`).
 */
export function isStoredLocalAvatar(avatar: string | null | undefined): boolean {
  return Boolean(
    avatar &&
      (avatar.startsWith(PRIVATE_AVATAR_PREFIX) || avatar.startsWith(`${AVATAR_UPLOAD_REL_DIR}/`))
  );
}

/**
 * Checks whether an avatar string is a stored file reference or a legacy Base64 `data:image/...` URI,
 * and returns the auth-protected API URL (`/api/students/:id/avatar`) to serve it.
 */
export function resolveStudentAvatarUrl(
  studentId: number,
  avatar: string | null | undefined,
  updatedAt?: Date | null
): string | null {
  if (!avatar) return null;
  if (avatar.startsWith('data:image/') || isStoredLocalAvatar(avatar)) {
    const version = updatedAt ? updatedAt.getTime() : 0;
    return `/api/students/${studentId}/avatar?v=${version}`;
  }
  return avatar;
}

export interface PersistAvatarOptions {
  previousAvatar?: string | null;
  /** When true, stores outside `/public` under `.data/private-avatars` with an opaque filename */
  isPrivate?: boolean;
}

/**
 * Saves a Base64 `data:image/...` string to disk.
 * When `isPrivate` is true, writes to `.data/private-avatars` using an opaque filename
 * (never containing student codes or PII) and returns `private-avatar:<filename>`.
 * Otherwise writes to `/public/uploads/avatars/<prefix>-<hash>.<ext>`.
 */
export function persistAvatarDataUri(
  dataUri: string | null | undefined,
  prefix = 'avatar',
  previousOrOptions?: string | null | PersistAvatarOptions
): string | null {
  const options: PersistAvatarOptions =
    typeof previousOrOptions === 'object' && previousOrOptions !== null
      ? previousOrOptions
      : { previousAvatar: previousOrOptions };
  const { previousAvatar, isPrivate = false } = options;

  if (!dataUri) {
    removeAvatarFileIfLocal(previousAvatar);
    return null;
  }

  const trimmed = dataUri.trim();
  const match = DATA_URI_REGEX.exec(trimmed);
  if (!match) {
    // External URL (e.g. Google avatar) or preset key
    return trimmed;
  }

  if (isServerlessReadOnlyFs()) {
    return trimmed;
  }

  try {
    const ext = match[2] === 'jpeg' ? 'jpg' : match[2];
    const base64Data = match[3];
    const buffer = Buffer.from(base64Data, 'base64');
    const hash = crypto.createHash('sha1').update(buffer).digest('hex').slice(0, 16);

    const dir = isPrivate ? getPrivateAvatarDir() : getAvatarDir();
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    const fileName = isPrivate
      ? `st-${crypto.randomBytes(8).toString('hex')}-${hash}.${ext}`
      : `${prefix.replace(/[^a-zA-Z0-9_-]/g, '')}-${hash}.${ext}`;

    const filePath = path.join(dir, fileName);
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, buffer);
    }

    const newRef = isPrivate ? `${PRIVATE_AVATAR_PREFIX}${fileName}` : `${AVATAR_UPLOAD_REL_DIR}/${fileName}`;
    if (previousAvatar && previousAvatar !== newRef) {
      removeAvatarFileIfLocal(previousAvatar);
    }

    return newRef;
  } catch (err) {
    console.warn('[AvatarStorage] Disk write unavailable, falling back to inline data URI:', err);
    return trimmed;
  }
}

function resolveDiskAvatarFile(avatarPath: string | null | undefined): string | null {
  if (!avatarPath) return null;
  if (avatarPath.startsWith(PRIVATE_AVATAR_PREFIX)) {
    const fileName = path.basename(avatarPath.slice(PRIVATE_AVATAR_PREFIX.length));
    if (!fileName || fileName === '.' || fileName === '..') return null;
    return path.join(getPrivateAvatarDir(), fileName);
  }
  if (avatarPath.startsWith(`${AVATAR_UPLOAD_REL_DIR}/`)) {
    const fileName = path.basename(avatarPath);
    if (!fileName || fileName === '.' || fileName === '..') return null;
    return path.join(getAvatarDir(), fileName);
  }
  return null;
}

/**
 * Deletes an old local avatar file from private or public disk storage if it exists.
 */
export function removeAvatarFileIfLocal(avatarPath: string | null | undefined): void {
  if (!isStoredLocalAvatar(avatarPath)) return;
  if (isServerlessReadOnlyFs()) return;

  try {
    const fullPath = resolveDiskAvatarFile(avatarPath);
    if (fullPath && fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }
  } catch {
    // Ignore cleanup errors
  }
}

/**
 * Reads an avatar (private disk file, legacy `/uploads/avatars/...`, or Base64 `data:image/...`)
 * and returns `{ buffer, contentType, etag }` for binary HTTP responses.
 */
export function readAvatarBinary(
  avatar: string | null | undefined
): { buffer: Buffer; contentType: string; etag: string } | null {
  if (!avatar) return null;

  // 1. Disk-stored file (private student avatar or legacy /public/uploads/avatars/)
  const fullPath = resolveDiskAvatarFile(avatar);
  if (fullPath) {
    try {
      if (!fs.existsSync(fullPath)) return null;

      const buffer = fs.readFileSync(fullPath);
      const ext = path.extname(fullPath).toLowerCase();
      const contentType =
        ext === '.webp'
          ? 'image/webp'
          : ext === '.png'
            ? 'image/png'
            : ext === '.gif'
              ? 'image/gif'
              : 'image/jpeg';
      const etag = `"${crypto.createHash('sha1').update(buffer).digest('hex')}"`;
      return { buffer, contentType, etag };
    } catch {
      return null;
    }
  }

  // 2. Legacy Base64 data URI
  const match = DATA_URI_REGEX.exec(avatar);
  if (!match) return null;

  const buffer = Buffer.from(match[3], 'base64');
  const contentType = match[1];
  const etag = `"${crypto.createHash('sha1').update(avatar).digest('hex')}"`;
  return { buffer, contentType, etag };
}


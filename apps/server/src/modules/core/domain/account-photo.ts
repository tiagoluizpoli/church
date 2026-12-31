import type { UserId } from './branded-ids/user-id';

/** Account photo rules (spec #1773, section 3); the decode checks are the logo's. */
export const ACCOUNT_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const ACCOUNT_PHOTO_MIN_LONGEST_SIDE = 128;
export const ACCOUNT_PHOTO_MAX_LONGEST_SIDE = 256;
/** Open to every User: a small file must not unpack to a 1 GB picture. */
export const ACCOUNT_PHOTO_MAX_INPUT_PIXELS = 4096 * 4096;
export const ACCOUNT_PHOTO_CONTENT_TYPE = 'image/webp';
/** `private`: Cloudflare in front of the storage never keeps a removed photo at the edge. */
export const ACCOUNT_PHOTO_CACHE_CONTROL = 'private, max-age=86400';

interface DimensionsInput {
  width: number;
  height: number;
}

export type AccountPhotoDimensionRefusal =
  | 'ACCOUNT_PHOTO_TOO_SMALL'
  | 'ACCOUNT_PHOTO_NOT_SQUARE';

/** Longest side at least 128 px, and square: the web crops it to 1:1. */
export function accountPhotoDimensionRefusal({
  width,
  height,
}: DimensionsInput): AccountPhotoDimensionRefusal | null {
  if (Math.max(width, height) < ACCOUNT_PHOTO_MIN_LONGEST_SIDE) {
    return 'ACCOUNT_PHOTO_TOO_SMALL';
  }
  if (width !== height) return 'ACCOUNT_PHOTO_NOT_SQUARE';
  return null;
}

interface AccountPhotoPrefixInput {
  userId: UserId;
}

/**
 * Every file of the User, the trailing slash included, so another User whose
 * ID starts the same is never reached. An empty ID would name every User's.
 */
export function accountPhotoPrefix({
  userId,
}: AccountPhotoPrefixInput): string {
  if (userId.trim() === '' || userId.includes('/')) {
    throw new Error('An Account photo prefix needs a User ID');
  }
  return `public/users/${userId}/`;
}

interface AccountPhotoKeyInput extends AccountPhotoPrefixInput {
  /** A random UUID: the same picture again gets a new key, and no key can be worked out. */
  photoId: string;
}

export function accountPhotoKey({
  userId,
  photoId,
}: AccountPhotoKeyInput): string {
  return `${accountPhotoPrefix({ userId })}photo/${photoId}.webp`;
}

const PHOTO_FILE =
  /^photo\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;

interface IsAccountPhotoKeyInput extends AccountPhotoPrefixInput {
  key: string;
}

/**
 * Whether `key` is one of this User's photo files. `image` was writable by
 * anyone before `update-user` closed, so what it holds is never trusted as is.
 */
export function isAccountPhotoKey({ userId, key }: IsAccountPhotoKeyInput) {
  const prefix = accountPhotoPrefix({ userId });
  return key.startsWith(prefix) && PHOTO_FILE.test(key.slice(prefix.length));
}

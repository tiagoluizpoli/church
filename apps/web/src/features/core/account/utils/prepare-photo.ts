import { m } from '@church/i18n/messages';
import type { PreparedPhoto } from '@/features/core/account/utils/prepare-photo.types';

/** What the picker lists and checks; the server decides by the bytes. */
export const PHOTO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const BYTES_PER_MB = 1024 * 1024;
/** A phone's camera picture, picked as it is (spec #1773, section 8). */
const MAX_PICKED_MB = 25;
const MAX_PICKED_BYTES = MAX_PICKED_MB * BYTES_PER_MB;
/** Decoded larger than this, an old phone can run out of memory while cropping. */
const MAX_DECODED_SIDE = 2048;
/** The server's smallest photo: a square crop can't be wider than the shorter side. */
const MIN_SIDE = 128;

/** Decodes the picture the way the crop stage will, or rejects when the browser can't. */
function decode(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('unreadable'));
    image.src = url;
  }).finally(() => URL.revokeObjectURL(url));
}

/** The picture redrawn with its longest side at `MAX_DECODED_SIDE`. */
function shrink(image: HTMLImageElement): Promise<File | null> {
  const { naturalWidth, naturalHeight } = image;
  const scale = MAX_DECODED_SIDE / Math.max(naturalWidth, naturalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(naturalWidth * scale);
  canvas.height = Math.round(naturalHeight * scale);
  const context = canvas.getContext('2d');
  if (!context) return Promise.resolve(null);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) =>
    canvas.toBlob(
      (blob) =>
        resolve(blob && new File([blob], 'photo.png', { type: 'image/png' })),
      'image/png',
    ),
  );
}

/**
 * Checks a picked picture before anything is sent, since a refused upload
 * still counts toward the 10 an hour, then brings it down to 2048 px on its
 * longest side for the crop.
 */
export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  const unreadable = { error: m.account_photo_unreadable() };
  if (file.size > MAX_PICKED_BYTES)
    return {
      error: m.account_photo_pick_too_large({ limit: `${MAX_PICKED_MB} MB` }),
    };
  if (!PHOTO_TYPES.includes(file.type)) return unreadable;
  const image = await decode(file).catch(() => null);
  if (!image) return unreadable;
  const { naturalWidth, naturalHeight } = image;
  const longest = Math.max(naturalWidth, naturalHeight);
  const scale = Math.min(1, MAX_DECODED_SIDE / longest);
  // The shorter side as the crop gets it, after any shrinking.
  if (Math.round(Math.min(naturalWidth, naturalHeight) * scale) < MIN_SIDE)
    return { error: m.account_photo_pick_too_small() };
  if (scale === 1) return { file };
  const shrunk = await shrink(image);
  return shrunk ? { file: shrunk } : unreadable;
}

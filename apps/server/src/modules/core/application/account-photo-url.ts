import { isAccountPhotoKey } from '../domain/account-photo';
import type { AccountPhotoUrlInput } from '../domain/contracts/application/account-photo-url';

/**
 * The public URL of a User's Account photo; null without one, and for a value
 * that is not one of this User's photos. Every response that shows a photo
 * builds it here, so `image` never leaves as it is stored.
 */
export function accountPhotoUrl({
  objectStorage,
  userId,
  key,
}: AccountPhotoUrlInput): string | null {
  if (!key || !isAccountPhotoKey({ userId, key })) return null;
  return objectStorage.publicUrl({ key });
}

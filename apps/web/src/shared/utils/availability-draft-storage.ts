import type { ClearAvailabilityDraftsInput } from './availability-draft-storage.types';

export const AVAILABILITY_DRAFT_STORAGE_PREFIX = 'availability-draft';

function storage(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

/** Drops one User's availability answers kept unsent in this browser, for Account deletion. */
export function clearAvailabilityDrafts({
  userId,
}: ClearAvailabilityDraftsInput): void {
  const store = storage();
  if (!store) return;
  const prefix = `${AVAILABILITY_DRAFT_STORAGE_PREFIX}:${userId}:`;
  const keys = Array.from({ length: store.length }, (_, i) => store.key(i));
  for (const key of keys) {
    if (key?.startsWith(prefix)) {
      store.removeItem(key);
    }
  }
}

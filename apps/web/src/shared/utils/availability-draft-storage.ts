export const AVAILABILITY_DRAFT_STORAGE_PREFIX = 'availability-draft';

function storage(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

/** Drops every availability answer kept unsent in this browser, for Account deletion. */
export function clearAvailabilityDrafts(): void {
  const store = storage();
  if (!store) return;
  const keys = Array.from({ length: store.length }, (_, i) => store.key(i));
  for (const key of keys) {
    if (key?.startsWith(`${AVAILABILITY_DRAFT_STORAGE_PREFIX}:`)) {
      store.removeItem(key);
    }
  }
}

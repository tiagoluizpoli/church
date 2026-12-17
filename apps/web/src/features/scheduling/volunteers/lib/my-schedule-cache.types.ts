import type { z } from 'zod';

/** One signed-in User in one Active Church; a different pair is a different cache. */
export interface MyScheduleCacheScope {
  userId: string;
  churchId: string;
}

export interface StorageKeyInput {
  scope: MyScheduleCacheScope;
  key: string;
}

export interface ReadInput<T> extends StorageKeyInput {
  schema: z.ZodType<T>;
}

export interface CachedFetchInput<T> {
  scope: MyScheduleCacheScope | null;
  key: string;
  fetch: () => Promise<T>;
}

export interface ReadCachedCopyInput<T> {
  scope: MyScheduleCacheScope | null;
  key: string;
  schema: z.ZodType<T>;
}

export interface CachedReadOptionsInput<T> {
  scope: MyScheduleCacheScope | null;
  key: string;
  isOnline: boolean;
  schema: z.ZodType<T>;
}

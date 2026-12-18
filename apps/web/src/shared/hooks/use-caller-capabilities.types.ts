import type { CallerAccess } from '@/shared/hooks/caller-access.types';

export interface CallerCapabilitiesState {
  isResolving: boolean;
  /** The read failed (or answered for another Church): nothing is held, but this is not a "no capacity" result. */
  isError: boolean;
  retry: () => void;
  /** What the rules say the caller may do; while loading or after a failed read, nothing. */
  access: CallerAccess;
  /** The rules' identity, for a cache key; never read for an answer. */
  rulesKey: string;
}

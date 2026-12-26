import type { GetCallerCapabilities200ModuleLocksItem } from '@/infrastructure/api/churchAPI.schemas';
import type { CallerAccess } from '@/shared/hooks/caller-access.types';

export interface UseCallerCapabilitiesInput {
  /** The access was just read: mounting doesn't read it again. */
  onlyWatches?: boolean;
  /** Reads it again this often while the page is in front. */
  refetchInterval?: number;
}

export interface CallerCapabilitiesState {
  isResolving: boolean;
  /** The read failed (or answered for another Church): nothing is held, but this is not a "no capacity" result. */
  isError: boolean;
  retry: () => void;
  /** What the rules say the caller may do; while loading or after a failed read, nothing. */
  access: CallerAccess;
  /** The rules' identity, for a cache key; never read for an answer. */
  rulesKey: string;
  /** The Church's Modules that are on; undefined while unknown. Read it through `isModuleOff`. */
  modulesOn?: readonly string[];
  /** Each paid Module that is on, and whether it is locked or its Lock waits; undefined while unknown. */
  moduleLocks?: GetCallerCapabilities200ModuleLocksItem[];
  /** The caller's own Church Member id; undefined while unknown, null without a Church Membership. */
  memberId?: string | null;
}

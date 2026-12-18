import type { CallerAccess } from '@/shared/hooks/caller-access.types';

export interface CallerCapabilities {
  isChurchAdmin: boolean;
  leadsMinistries: boolean;
  hasVolunteerMembership: boolean;
}

export interface CallerCapabilitiesState extends CallerCapabilities {
  isResolving: boolean;
  /** Ministries the caller leads, for scoping reads that narrow with authority. */
  ledMinistryIds: string[];
  /** The read failed (or answered for another Church): all capabilities are false, but this is not a "no capacity" result. */
  isError: boolean;
  retry: () => void;
  /** What the rules say the caller may do; while loading or after a failed read, nothing. */
  access: CallerAccess;
  /** The rules' identity, for a cache key; never read for an answer. */
  rulesKey: string;
}

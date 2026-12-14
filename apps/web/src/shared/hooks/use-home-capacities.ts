import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import type { HomeCapacityState } from '@/shared/hooks/use-home-capacities.types';

/**
 * Additive Home capacities from the caller-capabilities boundary. `ready`
 * with no capacity is the only plain-member result; a failed read is `error`.
 */
export function useHomeCapacities(): HomeCapacityState {
  const capabilities = useCallerCapabilities();
  if (capabilities.isResolving) return { status: 'resolving' };
  if (capabilities.isError) {
    return { status: 'error', retry: capabilities.retry };
  }
  const { isChurchAdmin, ledMinistryIds } = capabilities;
  const ledKey =
    // list-order: an identity key for the led Ministries, never shown as a list.
    [...ledMinistryIds].sort().join(',');
  const leadershipScope = `${isChurchAdmin ? 'admin' : 'leader'}:${ledKey}`;
  return {
    status: 'ready',
    capacities: {
      church: capabilities.isChurchAdmin,
      leadership: capabilities.isChurchAdmin || capabilities.leadsMinistries,
      serving: capabilities.hasVolunteerMembership,
      leadershipScope,
    },
  };
}

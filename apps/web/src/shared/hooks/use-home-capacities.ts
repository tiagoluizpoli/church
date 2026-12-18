import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import type {
  HomeCapacityState,
  HomeSectionPermission,
} from '@/shared/hooks/use-home-capacities.types';

/**
 * Additive Home capacities from the caller-capabilities boundary. `ready`
 * with no capacity is the only plain-member result; a failed read is `error`.
 */
export function useHomeCapacities(): HomeCapacityState {
  const capabilities = useCallerCapabilities();
  const scope = useCallerCapabilitiesScope();
  if (capabilities.isResolving) return { status: 'resolving' };
  if (capabilities.isError) {
    return { status: 'error', retry: capabilities.retry };
  }
  const { access, rulesKey } = capabilities;
  // Each section is a place on Home: held anywhere opens it, never one record.
  const holds = (permission: HomeSectionPermission) =>
    access.heldAnywhere({ permission }) !== null;
  return {
    status: 'ready',
    capacities: {
      church: holds('core:church-settings.view'),
      cycles: holds('core:calendar.view'),
      leadership: holds('scheduling:schedules.view'),
      serving: holds('core:own-dashboard.view'),
      churchWide: access.can({
        permission: 'scheduling:schedules.view',
        record: { churchId: scope?.churchId ?? '', ministryId: null },
      }),
      leadershipScope: rulesKey,
    },
  };
}

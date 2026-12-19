import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import type {
  HomeCapacityState,
  HomeSectionPermission,
} from '@/shared/hooks/use-home-capacities.types';
import { isModuleOff } from '@/shared/utils/module-state';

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
  const { access, rulesKey, modulesOn } = capabilities;
  const schedulingOn = !isModuleOff({ module: 'scheduling', modulesOn });
  // Each section is a place on Home: held anywhere opens it, never one record.
  const holds = (permission: HomeSectionPermission) =>
    access.heldAnywhere({ permission }) !== null;
  return {
    status: 'ready',
    capacities: {
      church: holds('core:church-settings.view'),
      cycles: holds('core:calendar.view'),
      leadership: holds('scheduling:schedules.view'),
      // Core's permission, but the section is Scheduling's.
      serving: schedulingOn && holds('core:own-dashboard.view'),
      churchWide: access.can({
        permission: 'scheduling:schedules.view',
        record: { churchId: scope?.churchId ?? '', ministryId: null },
      }),
      leadershipScope: rulesKey,
    },
  };
}

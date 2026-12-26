import type { UseBoardAccessInput } from './use-board-access.types';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';

/**
 * What the caller may change on one Ministry's board. A locked Module sends no
 * `change` permission (spec #1552), so all three answer no there.
 */
export function useBoardAccess({ ministryId }: UseBoardAccessInput) {
  const { access } = useCallerCapabilities({ onlyWatches: true });
  const churchId = useCallerCapabilitiesScope()?.churchId ?? '';
  const record = { churchId, ministryId };
  return {
    changesSchedule: access.can({
      permission: 'scheduling:schedules.change',
      record,
    }),
    changesAvailability: access.can({
      permission: 'scheduling:availability.change',
      record,
    }),
    resolvesSwaps: access.can({
      permission: 'scheduling:swap-requests.change',
      record,
    }),
  };
}

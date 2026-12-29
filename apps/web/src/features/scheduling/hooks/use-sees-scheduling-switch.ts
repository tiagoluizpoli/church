import type { UseMinistrySchedulingInput } from '@/features/scheduling/hooks/use-ministry-scheduling.types';
import { useSchedulingLocked } from '@/features/scheduling/hooks/use-scheduling-locked';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';

/**
 * Whether the caller sees the Ministry's switch of Scheduling: who may change
 * it. While the Module is locked nobody may, and it stays in sight for the same
 * people, read-only.
 */
export function useSeesSchedulingSwitch({
  ministryId,
}: UseMinistrySchedulingInput): boolean {
  const { access } = useCallerCapabilities();
  const churchId = useCallerCapabilitiesScope()?.churchId ?? '';
  const isLocked = useSchedulingLocked();
  return (
    access.can({
      permission: 'scheduling:ministry-settings.change',
      record: { churchId, ministryId },
    }) ||
    (isLocked &&
      access.can({
        permission: 'core:ministries.change',
        record: { churchId },
      }))
  );
}

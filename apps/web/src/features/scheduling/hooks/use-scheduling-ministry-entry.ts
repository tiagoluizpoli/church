import { m } from '@church/i18n/messages';
import { MinistrySchedulingHint } from '@/features/scheduling/components/ministry-scheduling-hint';
import { useMinistryScheduling } from '@/features/scheduling/hooks/use-ministry-scheduling';
import type { UseMinistrySchedulingInput } from '@/features/scheduling/hooks/use-ministry-scheduling.types';
import { useSeesSchedulingSwitch } from '@/features/scheduling/hooks/use-sees-scheduling-switch';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import type { MinistryModuleEntry } from '@/shared/components/ministry-sections.types';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { useModuleOff } from '@/shared/hooks/use-module-off';

/**
 * Scheduling's entry in a Ministry's Configurações; null while the Church has
 * it off, for who may not read the settings, and, once the Ministry stopped
 * using it, for who can't turn it on.
 */
export function useSchedulingMinistryEntry({
  ministryId,
}: UseMinistrySchedulingInput): MinistryModuleEntry | null {
  const { access } = useCallerCapabilities();
  const churchId = useCallerCapabilitiesScope()?.churchId ?? '';
  const isOff = useModuleOff({ module: 'scheduling' });
  const seesSwitch = useSeesSchedulingSwitch({ ministryId });
  const { data, isFetched } = useMinistryScheduling({ ministryId });
  const mayRead = access.can({
    permission: 'scheduling:usual-setup.view',
    record: { churchId, ministryId },
  });
  if (isOff || !mayRead) return null;
  if (data?.state === 'stopped' && !seesSwitch) return null;
  return {
    to: '/app/ministries/$ministryId/settings/scheduling',
    name: m.ministry_module_volunteer_scheduling_name,
    use: data?.state,
    // Not `isPending`: that comes back when a failed read is tried again.
    isPending: !isFetched,
    Hint: MinistrySchedulingHint,
  };
}

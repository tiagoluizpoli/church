import { m } from '@church/i18n/messages';
import { useUsualSetup } from '@/features/scheduling/components/usual-setup/usual-setup-queries';
import { useMinistryScheduling } from '@/features/scheduling/hooks/use-ministry-scheduling';
import type { MinistryModuleHintProps } from '@/shared/components/ministry-sections.types';

/** Under the Module's name in the list: when the team arrives, or how many times it serves. */
export function MinistrySchedulingHint({
  ministryId,
}: MinistryModuleHintProps) {
  const minutes = useMinistryScheduling({ ministryId }).data?.prepMinutes;
  const blocks = useUsualSetup({ ministryId }).data?.blocks;
  if (minutes) return m.ministry_module_minutes_hint({ minutes });
  if (minutes === undefined || !blocks) return null;
  return m.ministry_module_times_hint({
    served: blocks.filter(({ entry }) => entry?.serves).length,
    total: blocks.length,
  });
}

import { createFileRoute } from '@tanstack/react-router';
import { FormControlSizeProvider } from '@/components/ui/form-control-size';
import { UsualSetupBlockEditor } from '@/features/scheduling/components/usual-setup/usual-setup-block-editor';
import { useMinistryScheduling } from '@/features/scheduling/hooks/use-ministry-scheduling';
import { MD_MEDIA_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import type { MinistryInput } from '@/routes/app/_active-church/ministries/-ministry-sections.types';
import { MinistrySettingsArrival } from '@/routes/app/_active-church/ministries/-ministry-settings-arrival';
import { SchedulingSettingsGate } from '@/routes/app/_active-church/ministries/-scheduling-settings-gate';
import { AccessPending } from '@/shared/components/capability-gate';

interface MinistryTimeProps extends MinistryInput {
  blockId: string;
}

export const Route = createFileRoute(
  '/app/_active-church/ministries/$ministryId/settings_/scheduling/$blockId',
)({
  component: MinistryTimeRoute,
});

/** One time the Ministry may serve, on a page of its own: its people need the width. */
function MinistryTimeRoute() {
  const { ministryId, blockId } = Route.useParams();
  return (
    <SchedulingSettingsGate ministryId={ministryId}>
      <MinistryTime ministryId={ministryId} blockId={blockId} />
    </SchedulingSettingsGate>
  );
}

function MinistryTime({ ministryId, blockId }: MinistryTimeProps) {
  const isPhone = !useMediaQuery(MD_MEDIA_QUERY);
  const scheduling = useMinistryScheduling({ ministryId });
  if (scheduling.isPending) return <AccessPending />;
  // Not used: nothing to edit here, and its settings say so.
  if (scheduling.data?.state === 'stopped')
    return (
      <MinistrySettingsArrival
        ministryId={ministryId}
        entry="/app/ministries/$ministryId/settings/scheduling"
      />
    );
  return (
    <FormControlSizeProvider size={isPhone ? 'touch' : 'default'}>
      <UsualSetupBlockEditor ministryId={ministryId} blockId={blockId} />
    </FormControlSizeProvider>
  );
}

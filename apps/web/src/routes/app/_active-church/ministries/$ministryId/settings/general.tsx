import { createFileRoute } from '@tanstack/react-router';
import { MinistrySettings } from '@/features/core/ministries/components/ministry-settings';
import {
  useMinistrySettingsEntries,
  useShowsScheduling,
} from '@/routes/app/_active-church/ministries/-ministry-sections';
import { MinistrySettingsArrival } from '@/routes/app/_active-church/ministries/-ministry-settings-arrival';

export const Route = createFileRoute(
  '/app/_active-church/ministries/$ministryId/settings/general',
)({
  component: MinistryGeneralRoute,
});

function MinistryGeneralRoute() {
  const { ministryId } = Route.useParams();
  const { general } = useMinistrySettingsEntries({ ministryId });
  const hasSchedules = useShowsScheduling({ ministryId });
  if (!general) return <MinistrySettingsArrival ministryId={ministryId} />;
  return (
    <MinistrySettings ministryId={ministryId} hasSchedules={hasSchedules} />
  );
}

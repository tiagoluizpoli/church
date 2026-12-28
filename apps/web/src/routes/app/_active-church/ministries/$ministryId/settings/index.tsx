import { createFileRoute } from '@tanstack/react-router';
import { MinistrySettingsArrival } from '@/routes/app/_active-church/ministries/-ministry-settings-arrival';

export const Route = createFileRoute(
  '/app/_active-church/ministries/$ministryId/settings/',
)({
  component: MinistrySettingsRoute,
});

function MinistrySettingsRoute() {
  const { ministryId } = Route.useParams();
  return <MinistrySettingsArrival ministryId={ministryId} />;
}

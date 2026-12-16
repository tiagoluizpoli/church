import { createFileRoute } from '@tanstack/react-router';
import { MinistrySettings } from '@/features/core/ministries/components/ministry-settings';

export const Route = createFileRoute(
  '/app/_active-church/ministries/$ministryId/settings',
)({
  component: MinistrySettingsRoute,
});

function MinistrySettingsRoute() {
  const { ministryId } = Route.useParams();
  return <MinistrySettings ministryId={ministryId} />;
}

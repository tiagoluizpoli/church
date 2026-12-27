import { createFileRoute } from '@tanstack/react-router';
import { MinistrySettings } from '@/features/core/ministries/components/ministry-settings';
import { useShownMinistryModules } from '@/routes/app/_active-church/ministries/-ministry-sections';

export const Route = createFileRoute(
  '/app/_active-church/ministries/$ministryId/settings',
)({
  component: MinistrySettingsRoute,
});

function MinistrySettingsRoute() {
  const { ministryId } = Route.useParams();
  const modules = useShownMinistryModules({ ministryId });
  return <MinistrySettings ministryId={ministryId} modules={modules} />;
}

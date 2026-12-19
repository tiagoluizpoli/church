import { createFileRoute } from '@tanstack/react-router';
import { UsualSetupList } from '@/features/scheduling/components/usual-setup/usual-setup-list';
import { ModuleGate } from '@/shared/components/module-gate';

export const Route = createFileRoute(
  '/app/_active-church/ministries/$ministryId/usual-setup/',
)({
  component: MinistryUsualSetupRoute,
});

function MinistryUsualSetupRoute() {
  const { ministryId } = Route.useParams();
  return (
    <ModuleGate module="scheduling" placement="section">
      <UsualSetupList ministryId={ministryId} />
    </ModuleGate>
  );
}

import { createFileRoute } from '@tanstack/react-router';
import { UsualSetupBlockEditor } from '@/features/scheduling/components/usual-setup/usual-setup-block-editor';
import { ModuleGate } from '@/shared/components/module-gate';

export const Route = createFileRoute(
  '/app/_active-church/ministries/$ministryId/usual-setup/$blockId',
)({
  component: MinistryUsualSetupBlockRoute,
});

function MinistryUsualSetupBlockRoute() {
  const { ministryId, blockId } = Route.useParams();
  return (
    <ModuleGate module="scheduling" placement="section">
      <UsualSetupBlockEditor ministryId={ministryId} blockId={blockId} />
    </ModuleGate>
  );
}

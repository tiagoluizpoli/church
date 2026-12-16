import { createFileRoute } from '@tanstack/react-router';
import { InvitationDetailPage } from '@/features/core/invitations/components/invitation-detail-page';
import { CapabilityGate } from '@/shared/components/capability-gate';
import { isAdminOrLeader } from '@/shared/hooks/use-caller-capabilities';

export const Route = createFileRoute(
  '/app/_active-church/people/invitations_/$invitationKind/$invitationId',
)({
  component: InvitationDetailRoute,
});

function InvitationDetailRoute() {
  const { invitationKind, invitationId } = Route.useParams();
  return (
    <CapabilityGate allow={isAdminOrLeader} refusal="no-access">
      <InvitationDetailPage kind={invitationKind} id={invitationId} />
    </CapabilityGate>
  );
}

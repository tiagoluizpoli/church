import { createFileRoute } from '@tanstack/react-router';
import { MemberDetailPage } from '@/features/core/people/components/member-detail-page';
import { CapabilityGate } from '@/shared/components/capability-gate';

export const Route = createFileRoute('/app/_active-church/people/$memberId')({
  component: MemberDetailRoute,
});

function MemberDetailRoute() {
  const { memberId } = Route.useParams();
  return (
    <CapabilityGate
      allow={(access) =>
        access.heldAnywhere({ permission: 'core:people.view' })
      }
      refusal="no-access"
    >
      <MemberDetailPage memberId={memberId} />
    </CapabilityGate>
  );
}

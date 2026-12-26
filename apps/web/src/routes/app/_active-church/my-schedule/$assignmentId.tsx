import { createFileRoute } from '@tanstack/react-router';
import { AssignmentDetailPage } from '@/features/scheduling/volunteers/components/assignment-detail-page';
import { CapabilityGate } from '@/shared/components/capability-gate';

export const Route = createFileRoute(
  '/app/_active-church/my-schedule/$assignmentId',
)({
  component: AssignmentRoute,
});

function AssignmentRoute() {
  const { assignmentId } = Route.useParams();
  return (
    <CapabilityGate
      module="scheduling"
      allow={(access) =>
        access.heldAnywhere({ permission: 'scheduling:own-schedule.view' })
      }
      refusal="not-serving"
    >
      <AssignmentDetailPage key={assignmentId} assignmentId={assignmentId} />
    </CapabilityGate>
  );
}

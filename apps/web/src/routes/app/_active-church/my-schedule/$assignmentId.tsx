import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { AssignmentDetailPage } from '@/features/volunteers/components/assignment-detail-page';
import { CapabilityGate } from '@/shared/components/capability-gate';

export const Route = createFileRoute(
  '/app/_active-church/my-schedule/$assignmentId',
)({
  // PROTOTYPE #1378
  validateSearch: z.object({
    variant: z.string().optional(),
    state: z.string().optional(),
  }),
  component: AssignmentRoute,
});

function AssignmentRoute() {
  const { assignmentId } = Route.useParams();
  return (
    <CapabilityGate
      allow={({ hasVolunteerMembership }) => hasVolunteerMembership}
      refusal="not-serving"
    >
      <AssignmentDetailPage key={assignmentId} assignmentId={assignmentId} />
    </CapabilityGate>
  );
}

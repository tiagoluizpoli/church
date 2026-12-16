import { createFileRoute, Navigate } from '@tanstack/react-router';
import { PersonAccessTab } from '@/features/core/people/components/person-access-tab';
import { usePerson } from '@/features/core/people/people-queries';

export const Route = createFileRoute(
  '/app/_active-church/people/$memberId/access',
)({
  component: PersonAccessRoute,
});

/** Acesso e configurações; a caller the server sends no Church access to (a leader) lands on Ministérios. */
function PersonAccessRoute() {
  const { memberId } = Route.useParams();
  const person = usePerson({ memberId, refetchOnMount: false }).data;
  if (!person) return null;
  return person.churchAccess ? (
    <PersonAccessTab person={person} />
  ) : (
    <Navigate to="/app/people/$memberId" params={{ memberId }} replace />
  );
}

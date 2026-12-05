// PROTOTYPE (#1409 Adding a Church Member to a Ministry: screens): throwaway route.
import { createFileRoute } from '@tanstack/react-router';
import { useMinistry } from '@/features/ministries/ministry-queries';
import { MinistryMembersPrototype } from '@/features/people/components/add-to-ministry.prototype';

export const Route = createFileRoute(
  '/app/_active-church/ministries/$ministryId/members',
)({ component: MinistryMembersRoute });

function MinistryMembersRoute() {
  const { ministryId } = Route.useParams();
  const name = useMinistry({ ministryId }).data?.name ?? '';
  return (
    <MinistryMembersPrototype ministryId={ministryId} ministryName={name} />
  );
}

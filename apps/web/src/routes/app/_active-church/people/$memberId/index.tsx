import { createFileRoute } from '@tanstack/react-router';
import { PersonMinistriesTab } from '@/features/core/people/components/person-ministries-tab';
import { usePerson } from '@/features/core/people/people-queries';

export const Route = createFileRoute('/app/_active-church/people/$memberId/')({
  component: PersonMinistriesRoute,
});

/** The default tab; the layout renders it only once the person has loaded. */
function PersonMinistriesRoute() {
  const { memberId } = Route.useParams();
  const person = usePerson({ memberId, refetchOnMount: false }).data;
  return person ? <PersonMinistriesTab person={person} /> : null;
}

import { createFileRoute, useRouter } from '@tanstack/react-router';
import { useCallback } from 'react';
import { z } from 'zod';
import { InviteDialog } from '@/features/core/invitations/components/invite-dialog';
import { useInvitationList } from '@/features/core/invitations/invitation-queries';
import { PeopleDirectoryPage } from '@/features/core/people/components/people-directory-page';
import type { PeopleDirectoryPageProps } from '@/features/core/people/components/people-directory-page.types';
import { PEOPLE_SEARCH_MAX_LENGTH } from '@/features/core/people/people-queries';
import { CapabilityGate } from '@/shared/components/capability-gate';
import { NO_MINISTRY } from '@/shared/people/people-query-keys';
import type { PeopleFilters } from '@/shared/people/people-query-keys.types';

/** The directory's filters live in the URL so a return from a person restores them; a malformed value is dropped, not an error. */
const peopleSearchSchema = z.object({
  search: z
    .string()
    .trim()
    .min(1)
    .max(PEOPLE_SEARCH_MAX_LENGTH)
    .optional()
    .catch(undefined),
  // One Ministry, or the members in no Ministry; a stale `withoutMinistry` key is dropped with the other unknowns.
  ministryId: z
    .union([z.literal(NO_MINISTRY), z.string().uuid()])
    .optional()
    .catch(undefined),
  access: z
    .enum(['owner', 'admin', 'finance', 'leader', 'volunteer'])
    .optional()
    .catch(undefined),
});

export const Route = createFileRoute('/app/_active-church/people/')({
  validateSearch: (search) => peopleSearchSchema.parse(search),
  component: PeoplePage,
});

function PeoplePage() {
  // Only the known filters: the router keeps unknown keys, such as a stale `withoutMinistry`, in the search.
  const filters = Route.useSearch({
    select: ({ search, ministryId, access }): PeopleFilters => ({
      ...(search && { search }),
      ...(ministryId && { ministryId }),
      ...(access && { access }),
    }),
  });
  const navigate = Route.useNavigate();
  const router = useRouter();
  const onFiltersChange = useCallback(
    (next: PeopleFilters) => {
      // A late debounced search must not pull the user back from a person they opened; latestLocation already
      // holds an in-flight navigation, which the resolved matches do not.
      const here = router.buildLocation({ to: '/app/people' }).pathname;
      const trim = (path: string) => path.replace(/\/+$/, '');
      if (trim(router.latestLocation.pathname) !== trim(here)) return;
      navigate({ search: next, replace: true });
    },
    [router, navigate],
  );
  return (
    <CapabilityGate
      allow={(access) =>
        access.heldAnywhere({ permission: 'core:people.view' })
      }
      refusal="no-access"
    >
      <PeopleDirectory filters={filters} onFiltersChange={onFiltersChange} />
    </CapabilityGate>
  );
}

/** Inside the gate, so the pending count is read only where the directory is allowed, as before. */
function PeopleDirectory({
  filters,
  onFiltersChange,
}: Pick<PeopleDirectoryPageProps, 'filters' | 'onFiltersChange'>) {
  // Default filters share the Convites tab's cache; the pending count is scope-wide either way.
  const invitations = useInvitationList({ filters: {} });
  return (
    <PeopleDirectoryPage
      filters={filters}
      onFiltersChange={onFiltersChange}
      pendingInvitations={invitations.data?.pages[0]?.counts.pending}
      invite={<InviteDialog />}
    />
  );
}

import { createFileRoute, useRouter } from '@tanstack/react-router';
import { useCallback } from 'react';
import { z } from 'zod';
import { MinistryMembersInvite } from '@/features/core/invitations/components/ministry-members-invite';
import { MinistryMembersTab } from '@/features/core/ministries/components/ministry-members-tab';
import { MinistryMemberActions } from '@/features/core/people/components/ministry-member-actions';
import { MINISTRY_MEMBERS_SEARCH_MAX_LENGTH } from '@/shared/queries/ministry-members-queries';
import type { MinistryMembersFilters } from '@/shared/queries/ministry-members-queries.types';

/** The tab's filters live in the URL so a return from a person restores them; a malformed value is dropped, not an error. */
const membersSearchSchema = z.object({
  search: z
    .string()
    .trim()
    .min(1)
    .max(MINISTRY_MEMBERS_SEARCH_MAX_LENGTH)
    .optional()
    .catch(undefined),
  level: z.enum(['volunteer', 'leader']).optional().catch(undefined),
  roleId: z.string().uuid().optional().catch(undefined),
});

export const Route = createFileRoute(
  '/app/_active-church/ministries/$ministryId/members',
)({
  validateSearch: (search) => membersSearchSchema.parse(search),
  component: MinistryMembersRoute,
});

function MinistryMembersRoute() {
  const { ministryId } = Route.useParams();
  const filters = Route.useSearch();
  const navigate = Route.useNavigate();
  const router = useRouter();
  const onFiltersChange = useCallback(
    (next: MinistryMembersFilters) => {
      // A late debounced search must not pull the user back from a person they opened.
      const here = router.buildLocation({
        to: '/app/ministries/$ministryId/members',
        params: { ministryId },
      }).pathname;
      const trim = (path: string) => path.replace(/\/+$/, '');
      if (trim(router.latestLocation.pathname) !== trim(here)) return;
      navigate({ search: next, replace: true });
    },
    [router, navigate, ministryId],
  );
  return (
    <MinistryMembersTab
      ministryId={ministryId}
      filters={filters}
      onFiltersChange={onFiltersChange}
      invite={<MinistryMembersInvite ministryId={ministryId} />}
      renderMemberActions={({ member, view }) => (
        <MinistryMemberActions
          ministryId={ministryId}
          member={member}
          view={view}
        />
      )}
    />
  );
}

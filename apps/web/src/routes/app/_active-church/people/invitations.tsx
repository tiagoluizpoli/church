import { createFileRoute, useRouter } from '@tanstack/react-router';
import { useCallback } from 'react';
import { z } from 'zod';
import { InvitationListPage } from '@/features/core/invitations/components/invitation-list-page';
import type { InvitationFilters } from '@/features/core/invitations/invitation-queries';
import { invitationStatusParam } from '@/features/core/invitations/invitation-status';
import { CapabilityGate } from '@/shared/components/capability-gate';

export const Route = createFileRoute('/app/_active-church/people/invitations')({
  validateSearch: (search) =>
    z
      .object({
        email: z.string().trim().min(1).max(254).optional().catch(undefined),
        // Canonical comma-separated words; the default (Pendente + Expirado) stays off the URL.
        status: z
          .string()
          .optional()
          .catch(undefined)
          .transform((param) => invitationStatusParam({ param }))
          .optional(),
        ministryId: z.string().uuid().optional().catch(undefined),
        invitedAs: z
          .enum(['admin', 'leader', 'volunteer'])
          .optional()
          .catch(undefined),
      })
      .parse(search),
  component: InvitationsPage,
});

function InvitationsPage() {
  const filters = Route.useSearch();
  const navigate = Route.useNavigate();
  const router = useRouter();
  const onFiltersChange = useCallback(
    (next: InvitationFilters) => {
      const trim = (path: string) => path.replace(/\/+$/, '');
      if (
        trim(router.latestLocation.pathname) !==
        trim(router.buildLocation({ to: '/app/people/invitations' }).pathname)
      )
        return;
      navigate({ search: next, replace: true });
    },
    [navigate, router],
  );
  return (
    <CapabilityGate
      allow={(access) =>
        access.heldAnywhere({ permission: 'core:invitations.view' })
      }
      refusal="no-access"
    >
      <InvitationListPage filters={filters} onFiltersChange={onFiltersChange} />
    </CapabilityGate>
  );
}

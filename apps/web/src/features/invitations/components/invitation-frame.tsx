import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import {
  AppShell,
  type BreadcrumbSegmentOverride,
} from '@/components/app-shell';
import { RedemptionCard } from '@/features/invitations/components/redemption-card';
import { NotificationBell } from '@/features/notifications/components/notification-bell';
import { ActiveChurchProviders } from '@/shared/components/active-church-providers';
import { requireChurchTimezone } from '@/shared/utils/active-church-timezone';
import { activeChurchStatusQuery } from '@/shared/utils/entry-gate-cache';

interface InvitationFrameProps {
  userId: string | null;
  /** Crumbs for the invitation's own path, used inside the Church shell. */
  breadcrumbOverrides: BreadcrumbSegmentOverride[];
  children: ReactNode;
}

/**
 * The frame a signed-in invitation page renders in. With an Active Church it
 * is that Church's full shell, scoped as the Active Church layout scopes its
 * pages; otherwise the full-screen redemption card. Invitation routes stay
 * outside the Active Church guard so a person with no Church can redeem, so
 * this only reads the gate's status and never redirects.
 */
export function InvitationFrame({
  userId,
  breadcrumbOverrides,
  children,
}: InvitationFrameProps) {
  const { data: status, isPending } = useQuery(activeChurchStatusQuery());

  // Nothing to choose between yet: a wrong guess would flash the other frame.
  if (isPending) return null;

  if (status?.status !== 'resolved') {
    return <RedemptionCard>{children}</RedemptionCard>;
  }

  const { churchId, churchTimezone } = requireChurchTimezone({ status });
  return (
    <ActiveChurchProviders
      churchId={churchId}
      churchTimezone={churchTimezone}
      userId={userId}
    >
      <AppShell
        breadcrumbOverrides={breadcrumbOverrides}
        notificationBell={<NotificationBell />}
      >
        {/* Centred, not a WorkspacePage: an owner-approved exception for invitation screens. */}
        <div className="mx-auto w-full max-w-xl space-y-5 p-4 md:p-8">
          {children}
        </div>
      </AppShell>
    </ActiveChurchProviders>
  );
}

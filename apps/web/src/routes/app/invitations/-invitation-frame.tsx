import { m } from '@church/i18n/messages';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import {
  AppShell,
  type BreadcrumbSegmentOverride,
} from '@/components/app-shell';
import { FormControlSizeProvider } from '@/components/ui/form-control-size';
import { Pending } from '@/components/ui/pending';
import { LockNotice } from '@/features/billing/components/lock-notice';
import { OverduePayProvider } from '@/features/billing/components/overdue-pay-button';
import { RedemptionCard } from '@/features/core/invitations/components/redemption-card';
import { NotificationBell } from '@/features/core/notifications/components/notification-bell';
import { MD_MEDIA_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { ActiveChurchProviders } from '@/shared/components/active-church-providers';
import { requireChurchTimezone } from '@/shared/utils/active-church-timezone';
import { activeChurchStatusQuery } from '@/shared/utils/entry-gate-cache';

interface InvitationFrameProps {
  userId: string | null;
  /** Crumbs for the invitation's own path, used inside the Church shell. */
  breadcrumbOverrides: BreadcrumbSegmentOverride[];
  /** In the Church shell, sets the page in a narrow centred column; the card already sets its width. */
  centred?: boolean;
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
  centred = false,
  children,
}: InvitationFrameProps) {
  const { data: status, isPending } = useQuery(activeChurchStatusQuery());
  const isPhone = !useMediaQuery(MD_MEDIA_QUERY);

  // Nothing to choose between yet: a wrong guess would flash the other frame.
  // Shown as the Active Church gate shows its wait: the thin top progress bar.
  if (isPending) {
    return (
      <Pending label={m.shell_route_loading()}>
        <div className="fixed inset-x-0 top-0 z-50 h-0.5 animate-pulse bg-primary motion-reduce:animate-none" />
      </Pending>
    );
  }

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
      <OverduePayProvider>
        <AppShell
          breadcrumbOverrides={breadcrumbOverrides}
          notificationBell={<NotificationBell />}
          notice={<LockNotice />}
        >
          <FormControlSizeProvider size={isPhone ? 'touch' : 'default'}>
            {centred ? (
              // Centred, not a WorkspacePage: an owner-approved exception for invitation screens.
              <div className="mx-auto w-full max-w-xl space-y-5 p-4 md:p-8">
                {children}
              </div>
            ) : (
              children
            )}
          </FormControlSizeProvider>
        </AppShell>
      </OverduePayProvider>
    </ActiveChurchProviders>
  );
}

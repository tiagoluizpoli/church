import { m } from '@church/i18n/messages';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { buttonVariants } from '@/components/ui/button';
import { Pending } from '@/components/ui/pending';
import { AccountPage } from '@/features/core/account/components/account-page';
import { useAccountDeleted } from '@/features/core/account/hooks/use-account-deleted';
import { NotificationBell } from '@/features/core/notifications/components/notification-bell';
import { cn } from '@/lib/utils';
import { ActiveChurchProviders } from '@/shared/components/active-church-providers';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { requireChurchTimezone } from '@/shared/utils/active-church-timezone';
import { activeChurchStatusQuery } from '@/shared/utils/entry-gate-cache';

// Outside the Active Church guard: the account is the person's, not a Church's,
// so the page works with no Church at all (W11).
export const Route = createFileRoute('/app/account')({
  component: AccountRoute,
});

function AccountRoute() {
  const { session } = Route.useRouteContext();
  const onDeleted = useAccountDeleted();
  const { data: status, isPending } = useQuery(activeChurchStatusQuery());
  const user = session.data?.user;
  // With a Church the shell's crumb says the same.
  useDocumentTitle({ name: m.account_page_title() });
  if (!user) return null;

  const page = (
    <AccountPage
      userId={user.id}
      name={user.name}
      email={user.email}
      onDeleted={() => onDeleted({ userId: user.id })}
    />
  );

  // Nothing to choose between yet: a wrong guess would flash the other frame.
  if (isPending) {
    return (
      <Pending label={m.shell_route_loading()}>
        <div className="fixed inset-x-0 top-0 z-50 h-0.5 animate-pulse bg-primary motion-reduce:animate-none" />
      </Pending>
    );
  }

  if (status?.status !== 'resolved') {
    return (
      <div className="mx-auto min-h-screen w-full max-w-5xl">
        <header className="flex h-(--app-topbar-h) w-full items-center px-(--workspace-pad-x)">
          <Link
            to="/app"
            className={cn(
              buttonVariants({ variant: 'ghost' }),
              '-ml-2.5 min-h-11 text-sm md:min-h-0',
            )}
          >
            <ArrowLeft />
            {m.account_back()}
          </Link>
        </header>
        <main className="px-(--workspace-pad-x) pb-(--workspace-pad-y)">
          {page}
        </main>
      </div>
    );
  }

  const { churchId, churchTimezone } = requireChurchTimezone({ status });
  return (
    <ActiveChurchProviders
      churchId={churchId}
      churchTimezone={churchTimezone}
      userId={user.id}
    >
      <AppShell
        breadcrumbOverrides={[
          { segment: 'account', label: m.account_page_title() },
        ]}
        notificationBell={<NotificationBell />}
      >
        {page}
      </AppShell>
    </ActiveChurchProviders>
  );
}

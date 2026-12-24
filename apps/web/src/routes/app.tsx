import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { notificationCatalog } from '@/routes/app/-notification-catalog';
import { NotificationCatalogProvider } from '@/shared/components/notification-catalog';
import { ShellErrorFallback } from '@/shared/components/route-fallbacks';
import { useSignedOutTabSync } from '@/shared/hooks/use-signed-out-tab-sync';
import { getCachedSession } from '@/shared/utils/entry-gate-cache';

export const Route = createFileRoute('/app')({
  component: AppLayout,
  errorComponent: ShellErrorFallback,
  beforeLoad: async ({ location, context }) => {
    const session = await getCachedSession({
      queryClient: context.queryClient,
    });
    if (!session.data) {
      throw redirect({
        to: '/login',
        search: { redirect: location.href },
      });
    }
    return { session };
  },
});

// Here, not on the Active Church layout: the bell also shows on invitation pages,
// and every signed-in page leaves when another tab signs out.
function AppLayout() {
  if (useSignedOutTabSync()) return null;
  return (
    <NotificationCatalogProvider catalog={notificationCatalog}>
      <Outlet />
    </NotificationCatalogProvider>
  );
}

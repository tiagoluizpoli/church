import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { notificationCatalog } from '@/routes/app/-notification-catalog';
import { NotificationCatalogProvider } from '@/shared/components/notification-catalog';
import { ShellErrorFallback } from '@/shared/components/route-fallbacks';
import { getCachedSession } from '@/shared/utils/entry-gate-cache';

export const Route = createFileRoute('/app')({
  // Here, not on the Active Church layout: the bell also shows on invitation pages.
  component: () => (
    <NotificationCatalogProvider catalog={notificationCatalog}>
      <Outlet />
    </NotificationCatalogProvider>
  ),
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

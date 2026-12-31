import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { HomePage } from '@/features/core/home/components/home-page';
import {
  homePrioritySources,
  homeWidgets,
  useServingQuiet,
} from '@/routes/app/_active-church/-home-widgets';
import { notificationCatalog } from '@/routes/app/-notification-catalog';
import { CallerCapabilitiesScopeProvider } from '@/shared/components/caller-capabilities-scope';
import type { PrioritySource } from '@/shared/components/home-priority.types';
import type { WidgetDefinition } from '@/shared/components/home-widget-registry.types';
import { NotificationCatalogProvider } from '@/shared/components/notification-catalog';
import { TimezoneProvider } from '@/shared/components/timezone-provider';
import type { HomeNotice } from '@/shared/utils/home-notice';
import { DEFAULT_CHURCH_ID } from '@/tests/setup/active-church';

export const HOME_USER_ID = 'user-1';

interface RenderHomePageInput {
  notice?: HomeNotice;
  queryClient?: QueryClient;
  churchId?: string;
  /** The Modules' widgets and priority sources; the route's own by default. */
  widgets?: WidgetDefinition[];
  prioritySources?: PrioritySource[];
}

/**
 * Renders Home with the real capability hook under the Church scope the
 * layout provides, with the widgets the Home route assembles. Mock the API
 * boundary with `callerCapabilitiesApiMock` (`@/tests/setup/caller-capabilities`)
 * and `activeChurchApiMock` (`@/tests/setup/active-church`).
 */
export function renderHomePage({
  notice = {},
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  }),
  churchId = DEFAULT_CHURCH_ID,
  widgets = homeWidgets,
  prioritySources = homePrioritySources,
}: RenderHomePageInput = {}) {
  const tree = (nextNotice: HomeNotice) => (
    <QueryClientProvider client={queryClient}>
      <CallerCapabilitiesScopeProvider
        churchId={churchId}
        userId={HOME_USER_ID}
      >
        <TimezoneProvider churchTimezone="America/Sao_Paulo">
          <NotificationCatalogProvider catalog={notificationCatalog}>
            <HomePage
              notice={nextNotice}
              widgets={widgets}
              prioritySources={prioritySources}
              useServingQuiet={useServingQuiet}
            />
          </NotificationCatalogProvider>
        </TimezoneProvider>
      </CallerCapabilitiesScopeProvider>
    </QueryClientProvider>
  );
  const result = render(tree(notice));
  return { ...result, queryClient };
}

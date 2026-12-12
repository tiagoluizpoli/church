import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { HomePage } from '@/features/home/components/home-page';
import { CallerCapabilitiesScopeProvider } from '@/shared/components/caller-capabilities-scope';
import { TimezoneProvider } from '@/shared/components/timezone-provider';
import type { HomeNotice } from '@/shared/utils/home-notice';
import { DEFAULT_CHURCH_ID } from '@/tests/setup/active-church';

export const HOME_USER_ID = 'user-1';

interface RenderHomePageInput {
  notice?: HomeNotice;
  queryClient?: QueryClient;
  churchId?: string;
}

/**
 * Renders Home with the real capability hook under the Church scope the
 * layout provides. Mock the API boundary with `callerCapabilitiesApiMock`
 * (`@/tests/setup/caller-capabilities`) and `activeChurchApiMock`
 * (`@/tests/setup/active-church`).
 */
export function renderHomePage({
  notice = {},
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  }),
  churchId = DEFAULT_CHURCH_ID,
}: RenderHomePageInput = {}) {
  const tree = (nextNotice: HomeNotice) => (
    <QueryClientProvider client={queryClient}>
      <CallerCapabilitiesScopeProvider
        churchId={churchId}
        userId={HOME_USER_ID}
      >
        <TimezoneProvider churchTimezone="America/Sao_Paulo">
          <HomePage notice={nextNotice} />
        </TimezoneProvider>
      </CallerCapabilitiesScopeProvider>
    </QueryClientProvider>
  );
  const result = render(tree(notice));
  return { ...result, queryClient };
}

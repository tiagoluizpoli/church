import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type RenderResult, render } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { schedulingCalendarChangeReads } from '@/features/scheduling/utils/calendar-change-reads';
import { notificationCatalog } from '@/routes/app/-notification-catalog';
import { CalendarChangeReadsProvider } from '@/shared/components/calendar-change-reads';
import { NotificationCatalogProvider } from '@/shared/components/notification-catalog';
import { TimezoneProvider } from '@/shared/components/timezone-provider';

interface ProviderOptions {
  churchTimezone?: string;
  /** Pass one to inspect cache writes; defaults to a fresh client. */
  queryClient?: QueryClient;
}

interface WrapperProps {
  children: ReactNode;
}

/**
 * Renders a component inside the providers builder components depend on:
 * a fresh TanStack QueryClient (retries off), the TimezoneProvider and the
 * reads the planning layout hands the calendar, and the notice catalog the
 * `/app` route hands the bell, Home and the Notifications page.
 * Pair with the MSW harness (`setup/msw.ts`) to mock tRPC at the network edge.
 */
export function renderWithProviders(
  ui: ReactElement,
  options: ProviderOptions = {},
): RenderResult {
  const queryClient =
    options.queryClient ??
    new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });

  function Wrapper({ children }: WrapperProps) {
    return (
      <QueryClientProvider client={queryClient}>
        <TimezoneProvider churchTimezone={options.churchTimezone ?? 'UTC'}>
          <CalendarChangeReadsProvider reads={schedulingCalendarChangeReads}>
            <NotificationCatalogProvider catalog={notificationCatalog}>
              {children}
            </NotificationCatalogProvider>
          </CalendarChangeReadsProvider>
        </TimezoneProvider>
      </QueryClientProvider>
    );
  }

  return render(ui, { wrapper: Wrapper });
}

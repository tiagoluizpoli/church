import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useScheduleCycleBreadcrumb } from '@/features/scheduling/hooks/use-schedule-cycle-breadcrumb';
import { adminApi } from '@/utils/api-instances';

vi.mock('@/utils/api-instances', () => ({
  adminApi: {
    getSchedule: vi.fn(),
  },
}));

const mockedUseParams = vi.fn();
const mockedPathname = vi.fn(() => '/app/cycles');

vi.mock('@tanstack/react-router', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-router')>(
    '@tanstack/react-router',
  );
  return {
    ...actual,
    useParams: () => mockedUseParams(),
    useLocation: () => ({ pathname: mockedPathname() }),
  };
});

function renderScheduleCycleBreadcrumb() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return renderHook(() => useScheduleCycleBreadcrumb(), {
    wrapper: ({ children }) =>
      createElement(QueryClientProvider, { client: queryClient }, children),
  });
}

describe('useScheduleCycleBreadcrumb', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('never reads the leader Schedule on the volunteer full schedule', () => {
    mockedPathname.mockReturnValue('/app/my-schedule/ministry-1/cycle-1');
    mockedUseParams.mockReturnValue({
      ministryId: 'ministry-1',
      cycleId: 'cycle-1',
    });

    const { result } = renderScheduleCycleBreadcrumb();

    expect(result.current).toBeNull();
    expect(adminApi.getSchedule).not.toHaveBeenCalled();
  });

  it('reads the leader Schedule on a Schedule page', async () => {
    mockedPathname.mockReturnValue('/app/schedules/ministry-1/cycle-1/assign');
    mockedUseParams.mockReturnValue({
      ministryId: 'ministry-1',
      cycleId: 'cycle-1',
    });
    vi.mocked(adminApi.getSchedule).mockReturnValue(new Promise(() => {}));

    renderScheduleCycleBreadcrumb();

    await waitFor(() =>
      expect(adminApi.getSchedule).toHaveBeenCalledWith(
        'ministry-1',
        'cycle-1',
      ),
    );
  });

  it('names the Cycle from the leader Schedule', async () => {
    mockedPathname.mockReturnValue('/app/schedules/ministry-1/cycle-1');
    mockedUseParams.mockReturnValue({
      ministryId: 'ministry-1',
      cycleId: 'cycle-1',
    });
    vi.mocked(adminApi.getSchedule).mockResolvedValue({
      affectedVolunteerCount: 0,
      ministry: { id: 'ministry-1', name: 'Greeters' },
      cycle: {
        id: 'cycle-1',
        name: 'August 2026',
        startDate: '2026-08-01',
        endDate: '2026-08-31',
        state: 'open',
      },
      stage: 'asking',
      lateMarkCount: 0,
      openSwapRequestCount: 0,
      gapCount: 0,
      canAssemble: true,
      assignedCount: 0,
    });

    const { result } = renderScheduleCycleBreadcrumb();

    await waitFor(() =>
      expect(result.current).toEqual({
        segment: 'cycle-1',
        label: 'August 2026',
      }),
    );
  });

  it('leaves a planning page to the calendar', () => {
    mockedPathname.mockReturnValue('/app/cycles/cycle-1');
    mockedUseParams.mockReturnValue({ cycleId: 'cycle-1' });

    const { result } = renderScheduleCycleBreadcrumb();

    expect(result.current).toBeNull();
    expect(adminApi.getSchedule).not.toHaveBeenCalled();
  });
});

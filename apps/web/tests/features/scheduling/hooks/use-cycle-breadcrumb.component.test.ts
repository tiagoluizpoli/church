import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCycleBreadcrumb } from '@/features/scheduling/hooks/use-cycle-breadcrumb';
import { adminApi } from '@/utils/api-instances';

vi.mock('@/utils/api-instances', () => ({
  adminApi: {
    getCycle: vi.fn(),
    getSchedule: vi.fn(),
  },
}));

const mockedUseParams = vi.fn();
const mockedPathname = vi.fn(() => '/app/planning');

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

const mockedGetCycle = vi.mocked(adminApi.getCycle);

function renderCycleBreadcrumb() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return renderHook(() => useCycleBreadcrumb(), {
    wrapper: ({ children }) =>
      createElement(QueryClientProvider, { client: queryClient }, children),
  });
}

describe('useCycleBreadcrumb', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('resolves the cycle name when the route matches with a cycleId param', async () => {
    mockedUseParams.mockReturnValue({ cycleId: 'cycle-1' });
    mockedGetCycle.mockResolvedValue({
      cycle: {
        id: 'cycle-1',
        churchId: 'church-1',
        name: 'August 2026',
        startDate: '2026-08-01',
        endDate: '2026-08-31',
        state: 'draft',
        createdAt: '2026-07-01T00:00:00.000Z',
        updatedAt: '2026-07-01T00:00:00.000Z',
      },
      events: [],
      counts: { eventCount: 0, eventTimeBlockCount: 0 },
    });

    const { result } = renderCycleBreadcrumb();

    await waitFor(() =>
      expect(result.current).toEqual({
        segment: 'cycle-1',
        label: 'August 2026',
      }),
    );
    expect(mockedGetCycle).toHaveBeenCalledWith('cycle-1');
  });

  it('returns null when the matched route has no cycleId param', () => {
    mockedUseParams.mockReturnValue({});

    const { result } = renderCycleBreadcrumb();

    expect(result.current).toBeNull();
    expect(mockedGetCycle).not.toHaveBeenCalled();
  });

  it('never reads the leader Schedule on the volunteer full schedule', () => {
    mockedPathname.mockReturnValue('/app/my-schedule/ministry-1/cycle-1');
    mockedUseParams.mockReturnValue({
      ministryId: 'ministry-1',
      cycleId: 'cycle-1',
    });

    const { result } = renderCycleBreadcrumb();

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

    renderCycleBreadcrumb();

    await waitFor(() =>
      expect(adminApi.getSchedule).toHaveBeenCalledWith(
        'ministry-1',
        'cycle-1',
      ),
    );
  });
});

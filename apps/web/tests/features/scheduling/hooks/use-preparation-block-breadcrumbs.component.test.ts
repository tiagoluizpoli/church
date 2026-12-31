import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePreparationBlockBreadcrumbs } from '@/features/scheduling/hooks/use-preparation-block-breadcrumbs';
import { adminApi } from '@/utils/api-instances';

vi.mock('@/utils/api-instances', () => ({
  adminApi: {
    getSchedule: vi.fn(),
    getCycleParticipation: vi.fn(),
  },
}));

vi.mock('@/shared/hooks/use-timezone', () => ({
  useTimezone: () => ({ churchTimezone: 'UTC' }),
}));

vi.mock('@tanstack/react-router', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-router')>(
    '@tanstack/react-router',
  );
  return {
    ...actual,
    useParams: () => ({
      ministryId: 'ministry-1',
      cycleId: 'cycle-1',
      timeSlotId: 'block-1',
    }),
  };
});

function renderBreadcrumbs() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return renderHook(() => usePreparationBlockBreadcrumbs(), {
    wrapper: ({ children }) =>
      createElement(QueryClientProvider, { client: queryClient }, children),
  });
}

const HIDDEN_SLOTS = { segment: 'slots', label: null };

describe('usePreparationBlockBreadcrumbs', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('hides the "slots" segment while the block loads', () => {
    vi.mocked(adminApi.getSchedule).mockReturnValue(new Promise(() => {}));
    vi.mocked(adminApi.getCycleParticipation).mockReturnValue(
      new Promise(() => {}),
    );
    const { result } = renderBreadcrumbs();
    expect(result.current).toContainEqual(HIDDEN_SLOTS);
  });

  it('hides the "slots" segment when the read fails', async () => {
    vi.mocked(adminApi.getSchedule).mockRejectedValue(new Error('down'));
    vi.mocked(adminApi.getCycleParticipation).mockRejectedValue(
      new Error('down'),
    );
    const { result } = renderBreadcrumbs();
    await waitFor(() =>
      expect(vi.mocked(adminApi.getCycleParticipation)).toHaveBeenCalled(),
    );
    await waitFor(() => expect(result.current).toContainEqual(HIDDEN_SLOTS));
  });
});

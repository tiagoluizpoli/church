import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { myMinistryScheduleKey } from '@/features/scheduling/volunteers/components/my-ministry-schedule-page';
import { useMyMinistryScheduleBreadcrumb } from '@/features/scheduling/volunteers/hooks/use-my-ministry-schedule-breadcrumb';

vi.mock('@tanstack/react-router', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-router')>(
    '@tanstack/react-router',
  );
  return {
    ...actual,
    useParams: () => ({ ministryId: 'kids', cycleId: 'january' }),
    useLocation: () => ({ pathname: '/app/my-schedule/kids/january' }),
  };
});

describe('useMyMinistryScheduleBreadcrumb', () => {
  it('names the page itself, leaving no link to the Ministry segment alone', () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(
      myMinistryScheduleKey({ ministryId: 'kids', cycleId: 'january' }),
      { published: true, ministryName: 'Kids', cycleName: 'Janeiro 2027' },
    );

    const { result } = renderHook(() => useMyMinistryScheduleBreadcrumb(), {
      wrapper: ({ children }) =>
        createElement(QueryClientProvider, { client: queryClient }, children),
    });

    expect(result.current).toEqual([
      { segment: 'kids', label: null },
      { segment: 'january', label: 'Kids · Janeiro 2027' },
    ]);
  });
});

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { usePlanningAdminMutations } from '@/features/core/calendar/components/planning-admin/use-planning-admin-mutations';

const deletePlanningEventTimeBlock = vi.fn();

vi.mock('@/utils/api-instances', () => ({
  adminApi: {
    deletePlanningEventTimeBlock: (...args: unknown[]) =>
      deletePlanningEventTimeBlock(...args),
  },
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe('usePlanningAdminMutations', () => {
  it('refreshes the Cycle when "Excluir horário" is refused', async () => {
    deletePlanningEventTimeBlock.mockRejectedValue(new Error('refused'));
    const queryClient = new QueryClient();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const { result } = renderHook(
      () =>
        usePlanningAdminMutations({ queryClient, selectedCycleId: 'cycle-1' }),
      {
        wrapper: ({ children }) =>
          createElement(QueryClientProvider, { client: queryClient }, children),
      },
    );

    result.current.handleDeleteEventTimeBlock({
      eventId: 'event-1',
      eventTimeBlockId: 'block-1',
    });

    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: ['cycle-details', 'cycle-1'],
      }),
    );
  });
});

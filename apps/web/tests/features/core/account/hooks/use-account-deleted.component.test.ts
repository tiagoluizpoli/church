import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useAccountDeleted } from '@/features/core/account/hooks/use-account-deleted';

const mockNavigate = vi.fn();
const postSignedOut = vi.fn();

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => mockNavigate,
}));
vi.mock('@/shared/utils/sign-out-broadcast', () => ({
  postSignedOut: () => postSignedOut(),
}));

describe('useAccountDeleted', () => {
  it('tells the other tabs, as a sign-out does', async () => {
    const { result } = renderHook(() => useAccountDeleted(), {
      wrapper: ({ children }) =>
        createElement(
          QueryClientProvider,
          { client: new QueryClient() },
          children,
        ),
    });

    await result.current({ userId: 'user-a' });

    expect(postSignedOut).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith({
      to: '/login',
      search: { notice: 'account-deleted' },
    });
  });
});

import { m } from '@church/i18n/messages';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSignOut } from '@/shared/hooks/use-sign-out';
import { MY_SCHEDULE_STORAGE_PREFIX } from '@/shared/utils/my-schedule-storage';
import { STORAGE_PREFIX } from '@/shared/utils/notification-storage';

const mockNavigate = vi.fn();
const signOut = vi.fn();
const toastError = vi.fn();
const postSignedOut = vi.fn();

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => mockNavigate,
}));
vi.mock('sonner', () => ({
  toast: { error: (message: string) => toastError(message) },
}));
vi.mock('@/lib/auth-client', () => ({
  authClient: { signOut: (options: unknown) => signOut(options) },
}));
vi.mock('@/shared/utils/sign-out-broadcast', () => ({
  postSignedOut: () => postSignedOut(),
}));

const renderSignOut = () =>
  renderHook(() => useSignOut(), {
    wrapper: ({ children }) =>
      createElement(
        QueryClientProvider,
        { client: new QueryClient() },
        children,
      ),
  });

describe('useSignOut', () => {
  beforeEach(() => vi.clearAllMocks());

  it('says sign-out failed, and stays put, when the server cannot be reached', async () => {
    signOut.mockRejectedValue(new TypeError('Failed to fetch'));
    const { result } = renderSignOut();

    await result.current();

    expect(toastError).toHaveBeenCalledWith(m.sign_out_failed());
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(postSignedOut).not.toHaveBeenCalled();
  });

  it('says sign-out failed when the server refuses it', async () => {
    signOut.mockResolvedValue({ data: null, error: { status: 500 } });
    const { result } = renderSignOut();

    await result.current();

    expect(toastError).toHaveBeenCalledWith(m.sign_out_failed());
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(postSignedOut).not.toHaveBeenCalled();
  });

  it('leaves the signed-in pages, then drops the cached inbox from the query cache and storage', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(['notifications'], { items: [] });
    window.localStorage.setItem(`${STORAGE_PREFIX}:church-a:user-a`, '[]');
    const myScheduleKey = `${MY_SCHEDULE_STORAGE_PREFIX}:user-a:church-a:schedule`;
    window.localStorage.setItem(myScheduleKey, '{}');
    const { result } = renderHook(() => useSignOut(), {
      wrapper: ({ children }) =>
        createElement(QueryClientProvider, { client: queryClient }, children),
    });

    // Clearing while signed-in pages are mounted refetches them without a session.
    const cachedAtNavigate: unknown[] = [];
    mockNavigate.mockImplementation(async () => {
      cachedAtNavigate.push(queryClient.getQueryData(['notifications']));
    });

    result.current();
    await signOut.mock.calls[0]?.[0].fetchOptions.onSuccess();

    expect(cachedAtNavigate).toEqual([{ items: [] }]);

    expect(queryClient.getQueryData(['notifications'])).toBeUndefined();
    expect(
      window.localStorage.getItem(`${STORAGE_PREFIX}:church-a:user-a`),
    ).toBeNull();
    expect(window.localStorage.getItem(myScheduleKey)).toBeNull();
    expect(mockNavigate).toHaveBeenCalledWith({
      to: '/login',
      search: undefined,
    });
    expect(postSignedOut).toHaveBeenCalledTimes(1);
  });
});

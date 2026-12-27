import { AxiosError, AxiosHeaders } from 'axios';
import { toast } from 'sonner';
import { describe, expect, it, vi } from 'vitest';
import { createQueryClient, shouldRetry } from '@/utils/api';

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

function serverError(status: number) {
  const headers = new AxiosHeaders();
  return new AxiosError('failed', 'ERR_BAD_RESPONSE', undefined, undefined, {
    status,
    statusText: '',
    headers,
    config: { headers },
    data: {},
  });
}

describe('a session that ended (#2009)', () => {
  it.each([
    ['/app/account', '&notice=session-expired'],
    ['/invitations/church/1', ''],
  ])('leaves %s for sign-in, to come back to it', async (pathname, notice) => {
    const assign = vi.fn();
    vi.stubGlobal('window', {
      location: { pathname, search: '', hash: '', assign },
    });
    const client = createQueryClient();

    await client
      .fetchQuery({
        queryKey: ['thing'],
        queryFn: () => Promise.reject(serverError(401)),
        retry: false,
      })
      .catch(() => undefined);

    expect(assign).toHaveBeenCalledWith(
      `/login?redirect=${encodeURIComponent(pathname)}${notice}`,
    );
    vi.unstubAllGlobals();
  });
});

describe('query error policy', () => {
  it('retries a server error once for a query that shows its own error', () => {
    const once = { serverErrorRetries: 1 };
    expect(
      shouldRetry({ ...once, failureCount: 0, error: serverError(500) }),
    ).toBe(true);
    expect(
      shouldRetry({ ...once, failureCount: 1, error: serverError(500) }),
    ).toBe(false);
    expect(
      shouldRetry({ ...once, failureCount: 0, error: serverError(404) }),
    ).toBe(false);
  });

  it('toasts a failed query unless it shows its own error', async () => {
    const client = createQueryClient();
    const fail = () => Promise.reject(serverError(403));
    await client
      .fetchQuery({ queryKey: ['toasted'], queryFn: fail })
      .catch(() => {});
    expect(toast.error).toHaveBeenCalledTimes(1);
    await client
      .fetchQuery({
        queryKey: ['own-error'],
        queryFn: fail,
        meta: { showsOwnError: true },
      })
      .catch(() => {});
    expect(toast.error).toHaveBeenCalledTimes(1);
  });
});

describe('session expired on a save', () => {
  it('redirects once when mutations are answered 401', async () => {
    const onSessionExpired = vi.fn();
    const client = createQueryClient({ onSessionExpired });
    const onError = vi.fn();
    const save = () =>
      void client
        .getMutationCache()
        .build(client, {
          mutationFn: () => Promise.reject(serverError(401)),
          onError,
        })
        .execute(undefined);
    save();
    save();
    await vi.waitFor(() => expect(onSessionExpired).toHaveBeenCalledTimes(1));
    // The screen that saved is leaving for sign-in: no failure message.
    expect(onError).not.toHaveBeenCalled();
    await client
      .fetchQuery({
        queryKey: ['read'],
        queryFn: () => Promise.reject(serverError(401)),
      })
      .catch(() => {});
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('leaves other mutation errors to the screen that saved', async () => {
    vi.mocked(toast.error).mockClear();
    const onSessionExpired = vi.fn();
    const client = createQueryClient({ onSessionExpired });
    const onError = vi.fn();
    await client
      .getMutationCache()
      .build(client, {
        mutationFn: () => Promise.reject(serverError(500)),
        onError,
      })
      .execute(undefined)
      .catch(() => {});
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onSessionExpired).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });
});

import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSignedOutTabSync } from '@/shared/hooks/use-signed-out-tab-sync';
import { MY_SCHEDULE_STORAGE_PREFIX } from '@/shared/utils/my-schedule-storage';
import { STORAGE_PREFIX } from '@/shared/utils/notification-storage';

const reloadInto = vi.fn();
let onSignedOut: (() => void) | undefined;
const unsubscribe = vi.fn();

vi.mock('@/shared/utils/reload-into', () => ({
  reloadInto: (input: unknown) => reloadInto(input),
}));
vi.mock('@/shared/utils/sign-out-broadcast', () => ({
  subscribeToSignOut: (input: { onSignedOut: () => void }) => {
    onSignedOut = input.onSignedOut;
    return unsubscribe;
  },
}));

describe('useSignedOutTabSync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    onSignedOut = undefined;
  });

  it('another tab signs out: drops what this browser kept and loads the sign-in page anew', () => {
    const inboxKey = `${STORAGE_PREFIX}:church-a:user-a`;
    const myScheduleKey = `${MY_SCHEDULE_STORAGE_PREFIX}:user-a:church-a:schedule`;
    window.localStorage.setItem(inboxKey, '[]');
    window.localStorage.setItem(myScheduleKey, '{}');
    renderHook(() => useSignedOutTabSync());

    onSignedOut?.();

    expect(window.localStorage.getItem(inboxKey)).toBeNull();
    expect(window.localStorage.getItem(myScheduleKey)).toBeNull();
    expect(reloadInto).toHaveBeenCalledWith({ destination: '/login' });
  });

  it('stops listening when the signed-in pages unmount', () => {
    const { unmount } = renderHook(() => useSignedOutTabSync());

    unmount();

    expect(unsubscribe).toHaveBeenCalled();
    expect(reloadInto).not.toHaveBeenCalled();
  });
});

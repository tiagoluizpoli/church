import {
  createBrowserHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
  useBlocker,
} from '@tanstack/react-router';
import { act, render, renderHook, screen } from '@testing-library/react';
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

function UnsavedEditor() {
  useBlocker({ shouldBlockFn: () => true, enableBeforeUnload: true });
  return <p>Unsaved editor</p>;
}

// As AppLayout uses it: nothing is rendered once another tab signed out.
// What the browser asks before a load: true when a leave guard holds it.
function leaveIsHeld(): boolean {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

function Layout() {
  if (useSignedOutTabSync()) return null;
  return <UnsavedEditor />;
}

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
    const { result } = renderHook(() => useSignedOutTabSync());
    expect(result.current).toBe(false);

    act(() => onSignedOut?.());

    expect(result.current).toBe(true);
    expect(window.localStorage.getItem(inboxKey)).toBeNull();
    expect(window.localStorage.getItem(myScheduleKey)).toBeNull();
    expect(reloadInto).toHaveBeenCalledWith({ destination: '/login' });
  });

  it('takes the pages away, and with them their leave guards, before the load', async () => {
    const router = createRouter({
      routeTree: createRootRoute({ component: Layout }),
      history: createBrowserHistory(),
    });
    render(<RouterProvider router={router} />);
    await screen.findByText('Unsaved editor');
    expect(leaveIsHeld()).toBe(true);
    const atLoad: { editorShown: boolean; leaveHeld: boolean }[] = [];
    reloadInto.mockImplementation(() => {
      atLoad.push({
        editorShown: screen.queryByText('Unsaved editor') !== null,
        leaveHeld: leaveIsHeld(),
      });
    });

    act(() => onSignedOut?.());

    expect(atLoad).toEqual([{ editorShown: false, leaveHeld: false }]);
  });

  it('stops listening when the signed-in pages unmount', () => {
    const { unmount } = renderHook(() => useSignedOutTabSync());

    unmount();

    expect(unsubscribe).toHaveBeenCalled();
    expect(reloadInto).not.toHaveBeenCalled();
  });
});

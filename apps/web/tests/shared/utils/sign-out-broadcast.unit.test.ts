import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  postSignedOut,
  SIGN_OUT_BROADCAST_CHANNEL_NAME,
  subscribeToSignOut,
} from '@/shared/utils/sign-out-broadcast';

describe('sign-out cross-tab broadcast', () => {
  const cleanups: (() => void)[] = [];

  afterEach(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
    vi.unstubAllGlobals();
  });

  it("delivers another tab's sign-out to a subscriber", async () => {
    const heard = new Promise<void>((resolve) => {
      cleanups.push(subscribeToSignOut({ onSignedOut: resolve }));
    });

    const otherTab = new BroadcastChannel(SIGN_OUT_BROADCAST_CHANNEL_NAME);
    otherTab.postMessage(null);
    otherTab.close();

    await expect(heard).resolves.toBeUndefined();
  });

  it("reaches other tabs but not this tab's own subscribers", async () => {
    const onOwnSignOut = vi.fn();
    cleanups.push(subscribeToSignOut({ onSignedOut: onOwnSignOut }));
    const otherTab = new BroadcastChannel(SIGN_OUT_BROADCAST_CHANNEL_NAME);
    cleanups.push(() => otherTab.close());
    const otherTabHeard = new Promise<void>((resolve) => {
      otherTab.onmessage = () => resolve();
    });

    postSignedOut();
    await otherTabHeard;

    expect(onOwnSignOut).not.toHaveBeenCalled();
  });

  it('does nothing when BroadcastChannel is unavailable', () => {
    vi.stubGlobal('BroadcastChannel', undefined);

    expect(() => postSignedOut()).not.toThrow();
    const unsubscribe = subscribeToSignOut({ onSignedOut: vi.fn() });
    expect(() => unsubscribe()).not.toThrow();
  });
});

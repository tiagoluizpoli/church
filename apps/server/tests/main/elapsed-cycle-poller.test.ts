import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ElapsedCyclePoller } from '@/main/elapsed-cycle-poller';

const resolver = { resolveAll: vi.fn() };
const logError = vi.fn();
const INTERVAL_MS = 1000;

beforeEach(() => {
  vi.useFakeTimers();
  resolver.resolveAll.mockReset();
  logError.mockReset();
  resolver.resolveAll.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
});

function createPoller() {
  return new ElapsedCyclePoller({
    resolver,
    intervalMs: INTERVAL_MS,
    logError,
  });
}

describe('ElapsedCyclePoller', () => {
  it('resolves at start, then once per interval', async () => {
    const poller = createPoller();
    poller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(resolver.resolveAll).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(INTERVAL_MS);
    expect(resolver.resolveAll).toHaveBeenCalledTimes(2);

    await poller.stop();
    await vi.advanceTimersByTimeAsync(INTERVAL_MS * 3);
    expect(resolver.resolveAll).toHaveBeenCalledTimes(2);
  });

  it('skips a tick while the previous one is still running', async () => {
    let finish: () => void = () => {};
    resolver.resolveAll.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const poller = createPoller();
    poller.start();
    await vi.advanceTimersByTimeAsync(INTERVAL_MS * 2);
    expect(resolver.resolveAll).toHaveBeenCalledTimes(1);

    let stopped = false;
    const stopping = poller.stop().then(() => {
      stopped = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(stopped).toBe(false);
    finish();
    await stopping;
    expect(stopped).toBe(true);
  });

  it('logs only the error type and keeps going when a tick fails', async () => {
    resolver.resolveAll.mockRejectedValueOnce(new TypeError('secret detail'));
    const poller = createPoller();
    poller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(logError).toHaveBeenCalledExactlyOnceWith(
      '[ElapsedCyclePoller] tick failed: TypeError',
    );

    await vi.advanceTimersByTimeAsync(INTERVAL_MS);
    expect(resolver.resolveAll).toHaveBeenCalledTimes(2);
    await poller.stop();
  });
});

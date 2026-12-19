import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { OutboxDrainer } from '@/outbox-drainer';
import type { NotificationKindDelivery } from '@/outbox-kinds';

const TO = { name: 'ana', group: 'first' };
const isStillWanted = vi.fn();
const loadFacts = vi.fn();
const send = vi.fn();
const markSent = vi.fn();
const markFailed = vi.fn();
const recordDeliveryFacts = vi.fn();

const handler: NotificationKindDelivery<typeof TO> = {
  kind: 'greeting',
  dataSchema: z.object({ text: z.string() }),
  factsSchema: z.object({ text: z.string() }),
  loadFacts,
};

interface DrainInput {
  kind?: NotificationKindDelivery<typeof TO>;
  message?: object;
}

/** One attempt at one claimed row of the kind. */
function drain({
  kind = { ...handler, isStillWanted },
  message,
}: DrainInput = {}) {
  const row = {
    id: 'row-1',
    kind: 'notification',
    payload: { to: TO, kind: 'greeting', data: { text: 'hi' } },
    attempts: 0,
    channelOutcomes: {},
    ...message,
  };
  const drainer = new OutboxDrainer<unknown, typeof TO>({
    outboxRepository: {
      claimPending: async () => [row],
      markSent,
      markFailed,
      recordDeliveryFacts,
    } as never,
    kinds: { notificationKind: () => kind, emailMessageKind: () => undefined },
    emailTransport: {} as never,
    notifier: { send },
    unitOfWork: { run: (work) => work({}) },
    policy: {
      maxAttempts: 5,
      backoffBaseMinutes: 1,
      backoffCapMinutes: 60,
      processingLeaseMs: 60_000,
      emailIdempotencyRetentionMs: 60_000,
    } as never,
    errorReporter: { report: vi.fn() },
    tracing: { inSpan: ({ run }) => run(), activeTraceId: () => undefined },
  });
  return drainer.drainOnce({ limit: 10 });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  loadFacts.mockResolvedValue({ status: 'loaded', facts: { text: 'hi' } });
  send.mockResolvedValue({
    outcomes: {
      email: { status: 'delivered' },
      inbox: { status: 'delivered' },
    },
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a kind asked whether its message is still wanted', () => {
  it('skips the message for good, before anything is read or sent', async () => {
    isStillWanted.mockResolvedValue(false);

    expect(await drain()).toEqual({ claimed: 1, sent: 1, failed: 0 });

    expect(isStillWanted).toHaveBeenCalledExactlyOnceWith({ to: TO });
    expect(loadFacts).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    expect(markFailed).not.toHaveBeenCalled();
    expect(markSent).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        id: 'row-1',
        channelOutcomes: { email: 'skipped', inbox: 'skipped' },
      }),
    );
  });

  it('asks again on a retry, and keeps the channel already delivered', async () => {
    isStillWanted.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    send.mockResolvedValueOnce({
      outcomes: {
        email: { status: 'retryable', reason: 'busy' },
        inbox: { status: 'delivered' },
      },
    });

    await drain();
    expect(markFailed).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        status: 'pending',
        channelOutcomes: { inbox: 'delivered' },
      }),
    );
    await drain({
      message: {
        attempts: 1,
        channelOutcomes: { inbox: 'delivered' },
        payload: {
          to: TO,
          kind: 'greeting',
          data: { text: 'hi' },
          facts: { text: 'hi' },
        },
      },
    });

    expect(isStillWanted).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledTimes(1);
    expect(markSent).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        channelOutcomes: { email: 'skipped', inbox: 'delivered' },
      }),
    );
  });

  it('tries again later when the question itself fails', async () => {
    isStillWanted.mockRejectedValue(new Error('no answer'));

    expect(await drain()).toEqual({ claimed: 1, sent: 0, failed: 1 });

    expect(send).not.toHaveBeenCalled();
    expect(markSent).not.toHaveBeenCalled();
    expect(markFailed).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ status: 'pending' }),
    );
  });

  it('delivers a message still wanted, and one of a kind that never asks', async () => {
    isStillWanted.mockResolvedValue(true);

    await drain();
    await drain({ kind: handler });

    expect(send).toHaveBeenCalledTimes(2);
    expect(markSent).toHaveBeenCalledTimes(2);
  });
});

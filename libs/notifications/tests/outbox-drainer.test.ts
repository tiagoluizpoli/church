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

/** A retry of the row, whose first attempt froze these facts. */
const retryOf = (extra: object = {}) => ({
  attempts: 1,
  payload: {
    to: TO,
    kind: 'greeting',
    data: { text: 'hi' },
    facts: { text: 'old' },
  },
  ...extra,
});

describe('the facts a retry uses', () => {
  it('are the frozen ones for a kind that does not ask to read them again', async () => {
    await drain({ kind: handler, message: retryOf() });

    expect(loadFacts).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ data: { text: 'old' } }),
    );
  });

  it('are read and frozen again for a kind that asks', async () => {
    loadFacts.mockResolvedValue({ status: 'loaded', facts: { text: 'new' } });

    await drain({
      kind: { ...handler, rereadsFacts: true },
      message: retryOf(),
    });

    expect(recordDeliveryFacts).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: 'row-1', facts: { text: 'new' } }),
    );
    expect(send).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ data: { text: 'new' } }),
    );
  });

  it('skip a row whose subject is gone by the retry, though its email was prepared', async () => {
    loadFacts.mockResolvedValue({ status: 'gone' });

    await drain({
      kind: { ...handler, rereadsFacts: true },
      message: retryOf({
        channelOutcomes: { inbox: 'delivered' },
        emailDelivery: {},
      }),
    });

    expect(send).not.toHaveBeenCalled();
    expect(markSent).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        channelOutcomes: { email: 'skipped', inbox: 'delivered' },
      }),
    );
  });
});

describe('a direct email whose subject is gone', () => {
  const settle = vi.fn();
  const report = vi.fn();
  const tx = { name: 'the one transaction' };

  function drainEmail(row: object = {}) {
    const drainer = new OutboxDrainer({
      outboxRepository: {
        claimPending: async () => [
          {
            id: 'row-2',
            claimToken: 'claim',
            kind: 'letter',
            attempts: 0,
            ...row,
          },
        ],
        markSent,
        markFailed,
      } as never,
      kinds: {
        notificationKind: () => undefined,
        emailMessageKind: () => ({
          kind: 'letter',
          load: async () => ({ status: 'gone', settle }),
        }),
      },
      emailTransport: {} as never,
      notifier: { send },
      unitOfWork: { run: (work) => work(tx) },
      policy: {
        maxAttempts: 5,
        backoffBaseMinutes: 1,
        backoffCapMinutes: 60,
        processingLeaseMs: 60_000,
        emailIdempotencyRetentionMs: 60_000,
      } as never,
      errorReporter: { report },
      tracing: { inSpan: ({ run }) => run(), activeTraceId: () => undefined },
    });
    return drainer.drainOnce({ limit: 10 });
  }

  it('is settled in one transaction with what replaces it, and reported to nobody', async () => {
    markSent.mockResolvedValue(true);

    expect(await drainEmail()).toEqual({ claimed: 1, sent: 1, failed: 0 });

    expect(markSent).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: 'row-2', claimToken: 'claim', tx }),
    );
    expect(settle).toHaveBeenCalledExactlyOnceWith({ tx });
    expect(report).not.toHaveBeenCalled();
    expect(markFailed).not.toHaveBeenCalled();
  });

  it('replaces nothing once another drainer holds the row', async () => {
    markSent.mockResolvedValue(false);

    await drainEmail();

    expect(settle).not.toHaveBeenCalled();
  });

  it('replaces nothing when the email was already delivered', async () => {
    markSent.mockResolvedValue(true);

    await drainEmail({ emailDelivery: { deliveredAt: 'before' } });

    expect(markSent).toHaveBeenCalledTimes(1);
    expect(settle).not.toHaveBeenCalled();
  });
});

describe('a message refused for good', () => {
  const report = vi.fn();

  function drainRefused() {
    const drainer = new OutboxDrainer({
      outboxRepository: {
        claimPending: async () => [
          { id: 'row-3', claimToken: 'claim', kind: 'letter', attempts: 0 },
        ],
        markFailed,
      } as never,
      kinds: {
        notificationKind: () => undefined,
        emailMessageKind: () => ({
          kind: 'letter',
          load: async () => ({ status: 'refused', reason: 'closed' }),
        }),
      },
      emailTransport: {} as never,
      notifier: { send },
      unitOfWork: { run: (work) => work(undefined) },
      policy: { maxAttempts: 5, processingLeaseMs: 60_000 } as never,
      errorReporter: { report },
      tracing: { inSpan: ({ run }) => run(), activeTraceId: () => undefined },
    });
    return drainer.drainOnce({ limit: 10 });
  }

  it('is reported once its row is stored as failed', async () => {
    markFailed.mockResolvedValue(true);

    await drainRefused();

    expect(report).toHaveBeenCalledTimes(1);
  });

  it('is reported to nobody once this drainer no longer holds its row', async () => {
    markFailed.mockResolvedValue(false);

    expect(await drainRefused()).toEqual({ claimed: 1, sent: 0, failed: 1 });

    expect(report).not.toHaveBeenCalled();
  });
});

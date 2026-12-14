import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeliverableEmail } from '@/email-transport';

const sendMock = vi.fn();

vi.mock('resend', () => ({
  // `new Resend()` needs a constructible implementation, not an arrow function.
  Resend: vi.fn(
    class {
      emails = { send: sendMock };
    },
  ),
}));

const { ResendEmailTransport } = await import('@/resend-email-transport');

function buildEmail(): DeliverableEmail {
  return {
    request: {
      from: '"Grace Church" <hi@church.test>',
      to: 'invitee@example.com',
      subject: 'Join Worship Team',
      html: '<p>Join Worship Team</p>',
      text: 'Join Worship Team',
    },
  };
}

describe('ResendEmailTransport', () => {
  beforeEach(() => {
    sendMock.mockReset();
  });

  function makeSender() {
    return new ResendEmailTransport({ apiKey: 'test-key' });
  }

  it('refuses to construct without an API key', () => {
    expect(() => new ResendEmailTransport({ apiKey: '' })).toThrow(
      /RESEND_API_KEY/,
    );
  });

  it('maps a rejected send (network/connection error) to a retryable EmailSendError', async () => {
    sendMock.mockRejectedValue(new Error('fetch failed'));
    const sender = makeSender();

    await expect(sender.deliver({ email: buildEmail() })).rejects.toMatchObject(
      {
        message: 'fetch failed',
        retryable: true,
      },
    );
  });

  it('delivers a prepared email unchanged, passing the stable idempotency key', async () => {
    sendMock.mockResolvedValue({ data: { id: 'email-5' }, error: null });
    const sender = makeSender();
    const email = buildEmail();

    const result = await sender.deliver({
      email,
      idempotencyKey: 'outbox-message/row-1',
    });

    expect(sendMock).toHaveBeenCalledWith(email.request, {
      idempotencyKey: 'outbox-message/row-1',
    });
    expect(result).toEqual({ providerMessageId: 'email-5' });
  });

  it.each([
    ['invalid_idempotent_request', false],
    ['concurrent_idempotent_requests', true],
  ])('maps a 409 %s to retryable=%s', async (name, retryable) => {
    sendMock.mockResolvedValue({
      data: null,
      error: { message: 'idempotency conflict', name, statusCode: 409 },
    });
    const sender = makeSender();

    await expect(
      sender.deliver({
        email: buildEmail(),
        idempotencyKey: 'outbox-message/row-1',
      }),
    ).rejects.toMatchObject({ retryable });
  });

  it.each([
    [400, false],
    [401, false],
    [403, false],
    [422, false],
    [429, true],
    [500, true],
  ])('maps a %i response to retryable=%s', async (statusCode, retryable) => {
    sendMock.mockResolvedValue({
      data: null,
      error: { message: 'send failed', name: 'error', statusCode },
    });
    const sender = makeSender();

    await expect(sender.deliver({ email: buildEmail() })).rejects.toMatchObject(
      {
        message: 'send failed',
        retryable,
      },
    );
  });
});

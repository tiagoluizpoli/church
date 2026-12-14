import { describe, expect, it } from 'vitest';
import { CaptureEmailTransport } from '@/capture-email-transport';
import type { DeliverableEmail } from '@/email-transport';

const email: DeliverableEmail = {
  request: {
    from: '"Grace Church" <capture@church.test>',
    to: 'invitee@example.com',
    subject: 'Join Worship Team',
    html: '<p>Join Worship Team</p>',
    text: 'Join Worship Team',
  },
};

describe('CaptureEmailTransport', () => {
  it('deduplicates a repeated idempotency key, like the provider', async () => {
    const sender = new CaptureEmailTransport();

    await sender.deliver({ email, idempotencyKey: 'outbox-message/row-1' });
    await sender.deliver({ email, idempotencyKey: 'outbox-message/row-1' });
    await sender.deliver({ email, idempotencyKey: 'outbox-message/row-2' });

    expect(sender.delivered).toEqual([email, email]);
  });
});

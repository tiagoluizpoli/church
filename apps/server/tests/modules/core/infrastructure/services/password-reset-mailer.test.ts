import { DeliveryModeEmailTransport } from '@lunalabs/email';
import { describe, expect, it, vi } from 'vitest';
import { emailTemplates } from '@/main/di/email-templates';
import { CaptureEmailSender } from '@/modules/core/infrastructure/services/capture-email-sender';
import {
  createPasswordResetMailer,
  resetLifetime,
} from '@/modules/core/infrastructure/services/password-reset-mailer';
import { PreparingEmailSender } from '@/modules/core/infrastructure/services/preparing-email-sender';
import { TemplateEmailPreparer } from '@/modules/core/infrastructure/services/template-email-preparer';

describe('resetLifetime', () => {
  it.each([
    [3_600_000, { hours: 1 }],
    [7_200_000, { hours: 2 }],
    [5_400_000, { minutes: 90 }],
    [90_000, { minutes: 1 }],
  ])('states %i ms without promising longer than the policy', (ttlMs, expected) => {
    expect(resetLifetime({ ttlMs })).toEqual(expected);
  });
});

describe('createPasswordResetMailer', () => {
  const config = {
    passwordReset: { ttlMs: 3_600_000 },
    defaultLocale: 'en',
  } as const;

  it('reports a transport failure instead of throwing it into the auth response', async () => {
    const failure = new Error('provider down');
    const onSendError = vi.fn();
    const mail = createPasswordResetMailer({
      emailSender: { send: vi.fn().mockRejectedValue(failure) },
      config,
      webOrigin: 'https://app.church.test',
      onSendError,
    });

    await expect(
      mail({ user: { email: 'a@example.test' }, token: 't' }),
    ).resolves.toBeUndefined();
    await vi.waitFor(() => expect(onSendError).toHaveBeenCalledWith(failure));
  });

  it('sends a development/staging reset by the delivery mode read at request time', async () => {
    const mailpit = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });
    const resend = new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    });
    const findEmailDeliveryMode = vi.fn().mockResolvedValue('resend');
    const onSendError = vi.fn();
    const mail = createPasswordResetMailer({
      emailSender: new PreparingEmailSender({
        preparer: new TemplateEmailPreparer({
          from: 'Church <hi@church.test>',
          appName: 'Church',
          templates: emailTemplates,
        }),
        transport: new DeliveryModeEmailTransport({
          mailpit,
          resend,
          runtimeConfiguration: { findEmailDeliveryMode },
        }),
      }),
      config,
      webOrigin: 'https://app.church.test',
      onSendError,
    });

    await mail({ user: { email: 'a@example.test' }, token: 't' });
    await vi.waitFor(() => expect(resend.sent).toHaveLength(1));
    findEmailDeliveryMode.mockRejectedValue(new Error('database down'));
    await mail({ user: { email: 'a@example.test' }, token: 't' });

    await vi.waitFor(() => expect(onSendError).toHaveBeenCalledOnce());
    expect(mailpit.sent).toHaveLength(0);
    expect(resend.sent).toEqual([
      expect.objectContaining({ kind: 'auth.password-reset' }),
    ]);
  });
});

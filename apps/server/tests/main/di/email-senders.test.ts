import {
  CaptureEmailTransport,
  DeliveryModeEmailTransport,
  ResendEmailTransport,
  SmtpEmailTransport,
} from '@lunalabs/email';
import { describe, expect, it } from 'vitest';
import { createEmailSenders } from '@/main/di/email-senders';
import type { EmailSenderConfig } from '@/main/di/email-senders.types';
import { emailTemplates } from '@/main/di/email-templates';
import type { PasswordResetEmail } from '@/modules/core/domain/contracts/infrastructure/email-sender';
import { TemplateEmailPreparer } from '@/modules/core/infrastructure/services/template-email-preparer';

function config(overrides: Partial<EmailSenderConfig>): EmailSenderConfig {
  return {
    nodeEnv: 'development',
    environment: 'local',
    devSender: undefined,
    runtimeConfiguration: { findEmailDeliveryMode: async () => 'both' },
    appName: 'Church',
    resend: { apiKey: 'key', from: 'Church <a@b.test>' },
    smtp: {
      host: '127.0.0.1',
      port: 9,
      secure: false,
      from: 'Church <a@b.test>',
    },
    ...overrides,
  };
}

describe('createEmailSenders', () => {
  it.each([
    ['development', undefined, SmtpEmailTransport],
    ['development', 'smtp', SmtpEmailTransport],
    ['development', 'resend', ResendEmailTransport],
    ['development', 'capture', CaptureEmailTransport],
    ['test', undefined, CaptureEmailTransport],
    ['test', 'smtp', CaptureEmailTransport],
    ['test', 'resend', CaptureEmailTransport],
    ['production', undefined, ResendEmailTransport],
    ['production', 'smtp', ResendEmailTransport],
    ['production', 'capture', ResendEmailTransport],
  ] as const)('%s with %s selects the expected sender', (nodeEnv, devSender, expected) => {
    const { serverEmailSender } = createEmailSenders(
      config({ nodeEnv, devSender }),
    );
    expect(serverEmailSender.transport).toBeInstanceOf(expected);
  });

  it.each([
    ['development', 'production', DeliveryModeEmailTransport],
    ['staging', 'production', DeliveryModeEmailTransport],
    ['staging', 'development', DeliveryModeEmailTransport],
    ['production', 'production', ResendEmailTransport],
    ['production', 'development', ResendEmailTransport],
    ['staging', 'test', CaptureEmailTransport],
  ] as const)('the %s environment under NODE_ENV=%s selects the expected sender', (environment, nodeEnv, expected) => {
    const { serverEmailSender } = createEmailSenders(
      config({ environment, nodeEnv, devSender: 'capture' }),
    );
    expect(serverEmailSender.transport).toBeInstanceOf(expected);
  });

  it('prepares with the Resend sender address, so both destinations get one request', () => {
    const { serverEmailSender } = createEmailSenders(
      config({ environment: 'staging' }),
    );
    const payload = {
      kind: 'auth.password-reset',
      to: 'tester@example.test',
      resetUrl: 'https://app.test/reset-password?token=t',
      linkLifetime: { hours: 1 },
    } as const;
    const resend = new TemplateEmailPreparer({
      from: config({}).resend.from,
      appName: 'Church',
      templates: emailTemplates,
    });
    expect(serverEmailSender.prepare({ payload, locale: 'en' })).toEqual(
      resend.prepare({ payload, locale: 'en' }),
    );
  });

  it('requires Resend credentials in staging, so switching the mode later cannot fail at send', () => {
    expect(() =>
      createEmailSenders(
        config({
          environment: 'staging',
          resend: { apiKey: undefined, from: 'x' },
        }),
      ),
    ).toThrow(/RESEND_API_KEY/);
  });

  it('exposes capture inspection only when capture is the sender', () => {
    const capture = createEmailSenders(config({ devSender: 'capture' }));
    expect(capture.captureEmailSender).toBe(capture.serverEmailSender);
    for (const devSender of ['smtp', 'resend'] as const) {
      expect(
        createEmailSenders(config({ devSender })).captureEmailSender,
      ).toBeUndefined();
    }
    expect(
      createEmailSenders(config({ nodeEnv: 'production' })).captureEmailSender,
    ).toBeUndefined();
  });

  it('requires credentials when resend is selected, never falling back', () => {
    expect(() =>
      createEmailSenders(
        config({
          devSender: 'resend',
          resend: { apiKey: undefined, from: 'x' },
        }),
      ),
    ).toThrow(/RESEND_API_KEY/);
  });

  it.each([
    { user: 'mailer' },
    { password: 'secret' },
  ])('rejects incomplete SMTP credentials %o', (credentials) => {
    expect(() =>
      createEmailSenders(
        config({ smtp: { ...config({}).smtp, ...credentials } }),
      ),
    ).toThrow(/SMTP_USER and SMTP_PASSWORD/);
  });

  it('ignores SMTP settings when SMTP is not selected', () => {
    expect(() =>
      createEmailSenders(
        config({
          devSender: 'capture',
          smtp: { ...config({}).smtp, user: 'mailer' },
        }),
      ),
    ).not.toThrow();
  });

  it('starts when SMTP is unreachable and reports failure on send', async () => {
    const { serverEmailSender } = createEmailSenders(config({}));
    const payload: PasswordResetEmail = {
      kind: 'auth.password-reset',
      to: 'x@example.com',
      resetUrl: 'https://app.test/r',
      linkLifetime: { minutes: 5 },
    };
    const email = serverEmailSender.prepare({
      payload,
      locale: 'en',
    });
    await expect(serverEmailSender.deliver({ email })).rejects.toMatchObject({
      code: 'EMAIL_SEND_FAILED',
      retryable: true,
    });
  });
});

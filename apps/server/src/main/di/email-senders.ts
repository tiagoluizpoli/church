import {
  DeliveryModeEmailTransport,
  ResendEmailTransport,
  SmtpEmailTransport,
} from '@lunalabs/email';
import type {
  EmailSenderConfig,
  EmailSenders,
  SenderChoice,
} from './email-senders.types';
import { emailTemplates } from './email-templates';
import { CaptureEmailSender } from '@/modules/core/infrastructure/services/capture-email-sender';
import { PreparingEmailSender } from '@/modules/core/infrastructure/services/preparing-email-sender';
import { TemplateEmailPreparer } from '@/modules/core/infrastructure/services/template-email-preparer';

/**
 * Exactly one sender, chosen once: tests are capture, a production
 * environment (or a local NODE_ENV=production run) is Resend, a deployed
 * development or staging environment routes by the database delivery mode
 * over SMTP (its Mailpit) and Resend, and local development follows
 * `devSender` (default SMTP). Never falls back.
 */
export function createEmailSenders(config: EmailSenderConfig): EmailSenders {
  const { nodeEnv, environment, devSender, smtp, resend, appName, platform } =
    config;
  const choice: SenderChoice =
    nodeEnv === 'test'
      ? 'capture'
      : environment === 'production'
        ? 'resend'
        : environment !== 'local'
          ? 'delivery-mode'
          : nodeEnv === 'production'
            ? 'resend'
            : (devSender ?? 'smtp');

  if (choice === 'capture') {
    const capture = new CaptureEmailSender({
      appName,
      platform,
      templates: emailTemplates,
    });
    return { serverEmailSender: capture, captureEmailSender: capture };
  }
  if (choice !== 'resend' && Boolean(smtp.user) !== Boolean(smtp.password)) {
    throw new Error('SMTP_USER and SMTP_PASSWORD must be set together.');
  }
  const resendTransport = () =>
    new ResendEmailTransport({ apiKey: resend.apiKey ?? '' });
  const { from: smtpFrom, ...smtpTransportOptions } = smtp;
  const smtpTransport = () => new SmtpEmailTransport(smtpTransportOptions);
  // Delivery mode prepares with Resend's verified sender; Mailpit accepts any.
  const from = choice === 'smtp' ? smtpFrom : resend.from;
  const transport =
    choice === 'resend'
      ? resendTransport()
      : choice === 'smtp'
        ? smtpTransport()
        : new DeliveryModeEmailTransport({
            mailpit: smtpTransport(),
            resend: resendTransport(),
            runtimeConfiguration: config.runtimeConfiguration,
          });
  const serverEmailSender = new PreparingEmailSender({
    preparer: new TemplateEmailPreparer({
      from,
      appName,
      platform,
      templates: emailTemplates,
    }),
    transport,
  });
  return { serverEmailSender, captureEmailSender: undefined };
}

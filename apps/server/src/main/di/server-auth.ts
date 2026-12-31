import { appConfig } from '@church/app-config';
import { createAuth } from '@church/auth';
import { db } from '@church/db';
import { env } from '@church/env/server';
import type {
  CreateServerAuthInput,
  ServerAuthOptions,
} from './server-auth.types';
import { serverEmailSender } from './server-email-sender';
import type { EmailSender } from '@/modules/core/domain/contracts/infrastructure/email-sender';
import { createPasswordResetMailer } from '@/modules/core/infrastructure/services/password-reset-mailer';

const MS_PER_SECOND = 1000;

let resetMailSender: Pick<EmailSender, 'send'> = serverEmailSender;

/**
 * Composition points reset mail at its resolved sender. The one auth instance
 * is built at import, so the mailer reads this binding at send time instead.
 */
export function useResetMailSender(sender: Pick<EmailSender, 'send'>) {
  resetMailSender = sender;
}

/** The one policy set every server auth instance is built from. */
export const serverAuthOptions: ServerAuthOptions = {
  organizationMembershipLimit: appConfig.auth.organizationMembershipLimit,
  resetPasswordTokenExpiresIn: appConfig.passwordReset.ttlMs / MS_PER_SECOND,
  revokeSessionsOnPasswordReset: true,
  sendResetPassword: createPasswordResetMailer({
    emailSender: { send: (input) => resetMailSender.send(input) },
    config: appConfig,
    // The web app is the only allowed origin; no separate web-origin setting.
    webOrigin: env.CORS_ORIGIN,
    // Name only: the message or object may carry the reset URL and token.
    onSendError: (error) =>
      console.error(
        'Password reset email failed',
        error instanceof Error ? error.name : 'unknown error',
      ),
  }),
};

/** Same configuration, any database: the request instance or a transaction. */
export function createServerAuth({ database }: CreateServerAuthInput) {
  return createAuth({ database, ...serverAuthOptions });
}

export const auth = createServerAuth({ database: db });

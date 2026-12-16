import { PLATFORM_ACCENT } from '@church/domain-rules/email-accent';
import type { EmailIdentity } from '../../domain/contracts/infrastructure/email-layout';
import type {
  ChurchEmailPayload,
  PreparedEmail,
} from '../../domain/contracts/infrastructure/email-sender';
import type {
  PrepareEmailFromInput,
  PrepareLayoutEmailInput,
} from '../../domain/contracts/infrastructure/email-templates';
import { emailSender, renderEmailLayout } from './email-layout';

/**
 * The one renderer every EmailSender adapter prepares with, so capture and
 * Resend agree on content. Each Module's template list supplies the wording;
 * every kind renders on the shared layout, with plain text and the Church
 * sender (the app name for church-less kinds). A kind no list has is refused.
 */
export function prepareEmail({
  payload,
  templates,
  from,
  locale = 'en',
  appName,
  platform = {},
}: PrepareEmailFromInput): PreparedEmail {
  const template = templates.find((list) =>
    Object.hasOwn(list, payload.kind),
  )?.[payload.kind];
  if (!template) {
    throw new Error(`No email template for ${JSON.stringify(payload)}`);
  }
  const content = template.content({ payload, locale, appName });
  const { churchName } = payload;
  // A church-less kind (password reset) is an account email: platform
  // identity, never the credit.
  if (churchName === undefined) {
    return prepareLayoutEmail({
      payload,
      locale,
      from: emailSender({ displayName: appName, configuredFrom: from }),
      content,
      identity: {
        displayName: appName,
        logoUrl: platform.logoUrl,
        accent: PLATFORM_ACCENT,
      },
      credit: undefined,
    });
  }
  return prepareLayoutEmail({
    payload,
    locale,
    from: emailSender({ displayName: churchName, configuredFrom: from }),
    content,
    identity: churchIdentity({ ...payload, churchName }),
    credit: { appName, siteUrl: platform.siteUrl },
  });
}

/** The Church's own band; an unset accent is the app's default brand colour. */
function churchIdentity(payload: ChurchEmailPayload): EmailIdentity {
  return {
    displayName: payload.churchName,
    logoUrl: payload.churchLogoUrl ?? undefined,
    accent: payload.churchAccent ?? PLATFORM_ACCENT,
  };
}

/** A kind on the shared layout: HTML and text from the same content. */
export function prepareLayoutEmail({
  payload,
  locale,
  from,
  content,
  identity,
  credit,
}: PrepareLayoutEmailInput): PreparedEmail {
  const { subject, html, text } = renderEmailLayout({
    content,
    locale,
    identity,
    credit,
  });
  return {
    payload,
    locale,
    request: { from, to: payload.to, subject, html, text },
  };
}

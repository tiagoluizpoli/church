import {
  type NotificationOwner as InboxAddress,
  type NotificationTemplate,
  type RegisteredSink,
  registerSink,
  SINK_NAMES,
} from '@lunalabs/notifications';
import type { ChurchRecipient } from '../domain/contracts/application/church-notifications';
import type {
  RegisterChurchSinksInput,
  SinkTemplatesInput,
} from '../domain/contracts/application/church-notifier';
import type { EmailRecipientAddress } from '../domain/contracts/application/notification-kind-registry';
import type { EmailPayload } from '../domain/contracts/infrastructure/email-sender';
import type {
  NotificationDeliveryData,
  NotificationPayload,
  NotificationRequestKind,
} from '../domain/notification-kinds';
import { recipientLocale } from '../domain/services/notifications/recipient-locale';

/**
 * One channel's templates, one per registered kind that renders on it. The
 * drainer resolves `data` with the row's own kind handler, so each template
 * only ever receives its kind's facts.
 */
function sinkTemplates<TAddress, TContent>({
  kinds,
  render,
}: SinkTemplatesInput<TAddress, TContent>): Partial<
  Record<
    NotificationRequestKind,
    NotificationTemplate<NotificationDeliveryData, TAddress, TContent>
  >
> {
  const templates: Partial<
    Record<
      NotificationRequestKind,
      NotificationTemplate<NotificationDeliveryData, TAddress, TContent>
    >
  > = {};
  for (const handler of kinds.notificationKinds()) {
    const template = render({ handler });
    if (template) templates[handler.kind] = template;
  }
  return templates;
}

/**
 * Registers the email and inbox sinks once. Each lookup searches only within
 * the recipient's Church, so a non-member gets nothing on either channel.
 */
export function registerChurchSinks({
  config,
  churchRepository,
  emailSink,
  inboxSink,
  kinds,
}: RegisterChurchSinksInput): RegisteredSink<
  ChurchRecipient,
  NotificationRequestKind,
  NotificationDeliveryData
>[] {
  const email = registerSink<
    ChurchRecipient,
    NotificationRequestKind,
    NotificationDeliveryData,
    EmailRecipientAddress,
    EmailPayload
  >({
    name: SINK_NAMES.email,
    enabled: config.notifications.email.enabled,
    lookup: async ({ to }) => {
      const contact = await churchRepository.findMemberContact({
        id: to.churchId,
        userId: to.userId,
      });
      return contact === null
        ? null
        : {
            churchId: to.churchId,
            email: contact.email,
            firstName: contact.name.trim().split(/\s+/)[0] ?? '',
            locale: recipientLocale({
              recipient: to,
              defaultLocale: config.defaultLocale,
            }),
          };
    },
    // An inbox-only kind has no email template, so the email sink skips it.
    templates: sinkTemplates<EmailRecipientAddress, EmailPayload>({
      kinds,
      render: ({ handler }) => {
        const { email } = handler;
        return email && ((input) => email.call(handler, input));
      },
    }),
    sink: emailSink,
  });

  const inbox = registerSink<
    ChurchRecipient,
    NotificationRequestKind,
    NotificationDeliveryData,
    InboxAddress,
    NotificationPayload
  >({
    name: SINK_NAMES.inbox,
    enabled: config.notifications.inbox.enabled,
    lookup: async ({ to }) =>
      (await churchRepository.findMemberEmail({
        id: to.churchId,
        userId: to.userId,
      })) === null
        ? null
        : { recipientId: to.userId, scopeId: to.churchId },
    // An email-only kind has no inbox template, so the inbox skips it.
    templates: sinkTemplates<InboxAddress, NotificationPayload>({
      kinds,
      render: ({ handler }) => {
        const { inbox } = handler;
        return inbox && ((input) => inbox.call(handler, input));
      },
    }),
    sink: inboxSink,
  });

  return [email, inbox];
}

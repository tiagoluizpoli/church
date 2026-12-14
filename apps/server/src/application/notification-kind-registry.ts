import type {
  EmailMessageHandler,
  INotificationKindRegistry,
  KindLookupInput,
  NotificationKindHandler,
  NotificationKindRegistryInput,
} from '../domain/contracts/application/notification-kind-registry';

/** Every kind the Modules registered, each once; a second handler for a kind fails at startup. */
export class NotificationKindRegistry<TRecipient, TMessage>
  implements INotificationKindRegistry<TRecipient, TMessage>
{
  private readonly byNotificationKind = new Map<
    string,
    NotificationKindHandler<TRecipient>
  >();
  private readonly byEmailMessageKind = new Map<
    string,
    EmailMessageHandler<TMessage>
  >();

  constructor({
    notificationKinds,
    emailMessageKinds,
  }: NotificationKindRegistryInput<TRecipient, TMessage>) {
    for (const handler of notificationKinds) {
      if (this.byNotificationKind.has(handler.kind)) {
        throw new Error(`Notification kind "${handler.kind}" registered twice`);
      }
      this.byNotificationKind.set(handler.kind, handler);
    }
    for (const handler of emailMessageKinds) {
      if (this.byEmailMessageKind.has(handler.kind)) {
        throw new Error(
          `Outbox message kind "${handler.kind}" registered twice`,
        );
      }
      this.byEmailMessageKind.set(handler.kind, handler);
    }
  }

  notificationKind({
    kind,
  }: KindLookupInput): NotificationKindHandler<TRecipient> | undefined {
    return this.byNotificationKind.get(kind);
  }

  notificationKinds(): readonly NotificationKindHandler<TRecipient>[] {
    return [...this.byNotificationKind.values()];
  }

  emailMessageKind({
    kind,
  }: KindLookupInput): EmailMessageHandler<TMessage> | undefined {
    return this.byEmailMessageKind.get(kind);
  }
}

import type {
  EmailMessageHandler,
  INotificationKindRegistry,
  InboxPageInput,
  KindLookupInput,
  NotificationKindHandler,
  NotificationKindRegistryInput,
} from '../domain/contracts/application/notification-kind-registry';
import type { Notification } from '../domain/entities/notification';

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

  async rewordInboxPage({
    owner,
    notices,
  }: InboxPageInput<TRecipient>): Promise<Notification[]> {
    const reworded = new Map<Notification, Notification>();
    await Promise.all(
      [...this.byNotificationKind.values()].map(async (handler) => {
        const own = notices.filter(
          (notice) => notice.payload.kind === handler.kind,
        );
        if (!handler.rewordInbox || own.length === 0) return;
        const worded = await handler.rewordInbox({ owner, notices: own });
        own.forEach((notice, index) => {
          reworded.set(notice, worded[index] ?? notice);
        });
      }),
    );
    return notices.map((notice) => reworded.get(notice) ?? notice);
  }

  async listNeedingAction({
    owner,
    notices,
  }: InboxPageInput<TRecipient>): Promise<ReadonlySet<Notification['id']>> {
    const asking = await Promise.all(
      [...this.byNotificationKind.values()].map(async (handler) => {
        const own = notices.filter(
          (notice) => notice.payload.kind === handler.kind,
        );
        if (!handler.needsAction || own.length === 0) return [];
        const open = await handler.needsAction({ owner, notices: own });
        return own.filter((_, index) => open[index]);
      }),
    );
    return new Set(asking.flat().map((notice) => notice.id));
  }
}

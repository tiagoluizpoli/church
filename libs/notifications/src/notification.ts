import { Entity, type LooseProps } from '@lunalabs/building-blocks';
import type { Instant } from '@lunalabs/time';
import type { NotificationId } from './notification-id';

/** A kind with its data; the app's union of kinds narrows it. */
export interface NotificationPayloadShape {
  kind: string;
  data: unknown;
}

/** A recipient's own inbox within one scope: always both halves, never one alone. */
export interface NotificationOwner {
  recipientId: string;
  scopeId: string;
}

export interface NotificationPage<
  TPayload extends NotificationPayloadShape = NotificationPayloadShape,
> {
  items: Notification<TPayload>[];
  /** Opaque cursor for the next page; absent on the last one. */
  nextCursor?: string;
}

export type NotificationProps<TPayload extends NotificationPayloadShape> =
  NotificationOwner & {
    /** The outbox row this Notification was delivered from; unique, so a replay is idempotent. */
    sourceOutboxId: string;
    readAt?: Instant;
  } & TPayload;

export interface NotificationInput<TPayload extends NotificationPayloadShape> {
  props: LooseProps<NotificationProps<TPayload>>;
  id?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

/** One inbox notice to one recipient in one scope. */
export class Notification<
  TPayload extends NotificationPayloadShape = NotificationPayloadShape,
> extends Entity<NotificationProps<TPayload>, NotificationId> {
  constructor({
    props,
    id,
    createdAt,
    updatedAt,
  }: NotificationInput<TPayload>) {
    super({
      props: props as NotificationProps<TPayload>,
      id: id as NotificationId,
      createdAt,
      updatedAt,
    });
  }

  get recipientId(): string {
    return this._props.recipientId;
  }

  get scopeId(): string {
    return this._props.scopeId;
  }

  get sourceOutboxId(): string {
    return this._props.sourceOutboxId;
  }

  get readAt(): Instant | undefined {
    return this._props.readAt;
  }

  get payload(): TPayload {
    return {
      kind: this._props.kind,
      data: this._props.data,
    } as TPayload;
  }
}

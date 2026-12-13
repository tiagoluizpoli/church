import { pgEnum } from 'drizzle-orm/pg-core';

export const outboxMessageKindEnum = pgEnum('outbox_message_kind', [
  'invitation.chained',
  'invitation.church-bootstrap',
  'notification',
]);

export const outboxMessageStatusEnum = pgEnum('outbox_message_status', [
  'pending',
  'processing',
  'sent',
  'failed',
]);

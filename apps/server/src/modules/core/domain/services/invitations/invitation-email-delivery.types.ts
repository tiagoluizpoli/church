import type { OutboxMessageKind } from '@/modules/core/domain/contracts/infrastructure/outbox.repository';

export interface ProjectInvitationEmailDeliveryInput {
  /** The row's outbox kind; the list reads only invitation rows. */
  kind: OutboxMessageKind;
  status: 'pending' | 'processing' | 'sent' | 'failed';
  /** Per-sink outcomes of a `notification` row; keyed by sink name. */
  channelOutcomes?: Record<string, string> | null;
  sentAt?: Date | null;
  emailDeliveredAt?: Date | null;
}

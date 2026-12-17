import type { AppConfig } from '@church/app-config';
import type { ChurchId } from '../../branded-ids/church-id';
import type {
  CoreNotificationRequestDataOf,
  TransferDigestDeliveryFacts,
} from '../../notification-kinds';
import type { ChurchRecipient } from './church-notifications';
import type {
  EmailMessageHandler,
  EmailRecipientAddress,
  NotificationKindHandler,
} from './notification-kind-registry';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type {
  EmailPayload,
  EmailPreparer,
} from '@/modules/core/domain/contracts/infrastructure/email-sender';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { MinistryInvitationRepository } from '@/modules/core/domain/contracts/infrastructure/ministry-invitation.repository';
import type { MinistryMembershipRepository } from '@/modules/core/domain/contracts/infrastructure/ministry-membership.repository';
import type { OutboxMessage } from '@/modules/core/domain/contracts/infrastructure/outbox.repository';
import type { RoleRepository } from '@/modules/core/domain/contracts/infrastructure/role.repository';
import type { VolunteerTransferRepository } from '@/modules/core/domain/contracts/infrastructure/volunteer-transfer.repository';

/** Core's kinds: the Ministry invitation, the membership notices, the transfer digests and the invitation emails. */
export interface ICoreNotificationKinds {
  notificationKinds(): NotificationKindHandler<ChurchRecipient>[];
  emailMessageKinds(): EmailMessageHandler<OutboxMessage>[];
}

export interface CoreNotificationKindsDependencies {
  config: AppConfig;
  invitationRepository: MinistryInvitationRepository;
  churchRepository: ChurchRepository;
  ministryRepository: MinistryRepository;
  roleRepository: RoleRepository;
  /** Reads an added membership's level and Roles at delivery. */
  membershipRepository: MinistryMembershipRepository;
  volunteerTransferRepository: VolunteerTransferRepository;
  /** Renders the invitation emails this Module sends directly. */
  emailPreparer: EmailPreparer;
  /** Base URL of the web app, for deep links in emails. */
  webBaseUrl: string;
}

export interface LoadPendingInvitationFactsInput {
  churchId: ChurchId;
  ministryInvitationId: string;
  churchLocality?: string;
}

export interface CoreKindFactsInput<K extends CoreNotificationKind> {
  churchId: ChurchId;
  data: CoreNotificationRequestDataOf<K>;
}

export interface LoadTransferDigestFactsInput {
  to: ChurchRecipient;
  data: CoreNotificationRequestDataOf<
    'transfer_ministry_digest' | 'transfer_leaderless_ministry'
  >;
}

export type CoreNotificationKind =
  | 'ministry_invitation'
  | 'ministry_added'
  | 'ministry_removed'
  | 'ministry_leader_level_changed'
  | 'transfer_ministry_digest'
  | 'transfer_leaderless_ministry';

export interface TransferDigestEmailInput {
  kind: 'transfer.ministry-digest' | 'transfer.leaderless-ministry';
  data: TransferDigestDeliveryFacts;
  address: EmailRecipientAddress;
}

export interface LocaleForInput {
  email: string;
}

export interface PreparedInput {
  payload: EmailPayload;
  /** The recipient's address, which picks the language. */
  email: string;
}

/** The Church identity every queued request carries, frozen at queue time. */
export interface QueuedIdentity {
  churchLogoUrl: string | null;
  churchAccent: string | null;
}

export interface WithQueuedIdentityInput<
  TResolved,
  TData extends QueuedIdentity,
> {
  resolved: TResolved;
  data: TData;
}

export interface LoadedWithQueuedIdentityInput<
  TResolved,
  TData extends QueuedIdentity,
> {
  /** `null` when the change's subject no longer exists. */
  resolved: TResolved | null;
  data: TData;
}

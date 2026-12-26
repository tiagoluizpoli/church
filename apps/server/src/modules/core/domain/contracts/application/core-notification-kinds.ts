import type { AppConfig } from '@church/app-config';
import type { Instant } from '@lunalabs/time';
import type { ChurchId } from '../../branded-ids/church-id';
import type { UserId } from '../../branded-ids/user-id';
import type { OwnershipTransferCancelReason } from '../../entities/ownership-transfer';
import type {
  CoreNotificationRequestDataOf,
  MinistryInvitationDeliveryFacts,
  OwnershipTransferAudience,
  ResolvedDeliveryFacts,
  TransferDigestDeliveryFacts,
} from '../../notification-kinds';
import type { NamedPerson } from '../../services/notifications/named-people.types';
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
import type { OwnershipTransferRepository } from '@/modules/core/domain/contracts/infrastructure/ownership-transfer.repository';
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
  /** Reads an Ownership Transfer's names and time at delivery. */
  ownershipTransferRepository: OwnershipTransferRepository;
  /** Renders the invitation emails this Module sends directly. */
  emailPreparer: EmailPreparer;
  /** Base URL of the web app, for deep links in emails. */
  webBaseUrl: string;
  /** What a deleted person's name reads as (spec #1545, section 8). */
  deletedName: string;
}

export interface LoadPendingInvitationFactsInput {
  churchId: ChurchId;
  ministryInvitationId: string;
  churchLocality?: string;
}

/** A pending invitation's display facts, with who sent it: never part of the facts. */
export interface PendingInvitation {
  /** Null once the sender deleted their account. */
  inviterId: UserId | null;
  facts: ResolvedDeliveryFacts<MinistryInvitationDeliveryFacts>;
}

export interface SenderNameOfInput {
  /** Null once the sender deleted their account. */
  inviterId: UserId | null;
}

/**
 * Who sent an invitation. A deleted account resolves to a `null` name (spec
 * #1545); an account still linked but with no usable name is bad data.
 */
export type SenderName =
  | { status: 'resolved'; inviterName: string | null }
  | { status: 'unresolved' };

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

export interface ActorNameOfInput {
  /** Null once they deleted their account. */
  actorId: string | null;
}

export interface LoadOwnershipTransferFactsInput {
  churchId: ChurchId;
  ownershipTransferId: string;
  /** Who cancelled it; absent for a start or a completion, null once they deleted their account. */
  actorId?: string | null;
}

/** Every fact an Ownership Transfer notice or email may render, read at delivery. */
export interface OwnershipTransferFacts {
  ownershipTransferId: string;
  requesterName: string;
  receiverName: string;
  receiverMemberId: string | null;
  effectiveAt: Instant;
  churchName: string;
  churchTimezone: string;
  cancelReason: OwnershipTransferCancelReason | null;
  /** Set only when somebody other than the Owner who asked cancelled it. */
  cancelledByName?: string;
  /** The receiver's Acesso tab, or the People list once they left. */
  actionUrl: string;
}

export interface OwnershipTransferNoticeFactsInput {
  facts: OwnershipTransferFacts | null;
  audience: OwnershipTransferAudience;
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
  /** Who the prepared email names, and where, when only preparing tells. */
  namedPeople?: NamedPerson[];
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

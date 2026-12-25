import type { ChurchId } from '../../branded-ids/church-id';
import type { MinistryInvitationId } from '../../branded-ids/ministry-invitation-id';
import type { UserId } from '../../branded-ids/user-id';
import type { VolunteerId } from '../../branded-ids/volunteer-id';
import type { MinistryInvitation } from '../../entities/ministry-invitation';
import type { ModulesOn } from '../../module-state.types';
import type { CoreNotificationRequestSchemas } from '../../notification-kinds';
import type { InvitationUnavailableFailure } from './redemption-manager';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { IMinistryMembershipChange } from '@/modules/core/domain/contracts/application/ministry-membership-change';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { ChurchAccessRepository } from '@/modules/core/domain/contracts/infrastructure/church-access.repository';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { MinistryInvitationRepository } from '@/modules/core/domain/contracts/infrastructure/ministry-invitation.repository';
import type { RedemptionIdentityGateway } from '@/modules/core/domain/contracts/infrastructure/redemption-identity-gateway';
import type { SecurityLogRepository } from '@/modules/core/domain/contracts/infrastructure/security-log.repository';
import type { VolunteerRepository } from '@/modules/core/domain/contracts/infrastructure/volunteer.repository';
import type { VolunteerTransferRepository } from '@/modules/core/domain/contracts/infrastructure/volunteer-transfer.repository';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface GetTransferPreviewInput {
  ministryInvitationId: MinistryInvitationId;
  userId: UserId;
  now?: Date;
}

export interface TransferPreviewMembership {
  ministryName: string;
}

export interface TransferPreviewAssignment {
  eventName: string;
  eventTimeBlockStart: Date;
  roleName: string;
}

/**
 * Spec §8.7 layer 2: the review-and-acknowledge screen, populated with the
 * *actual* rows the transfer would touch.
 */
export interface ReviewableTransferPreview {
  kind: 'reviewable';
  sourceChurchName: string;
  /** The former Church's IANA zone, for showing the withdrawn Shifts' times. */
  sourceChurchTimezone: string;
  /** The former Church's Modules that are on: tells one that is off from nothing withdrawn. */
  sourceModulesOn: ModulesOn;
  destinationChurchName: string;
  endedMemberships: TransferPreviewMembership[];
  withdrawnAssignments: TransferPreviewAssignment[];
}

export type TransferPreview =
  | ReviewableTransferPreview
  | { kind: 'unavailable' }
  | { kind: 'identity-mismatch' }
  /** No active Volunteer profile in another Church — there is nothing to transfer. */
  | { kind: 'no-transfer-needed' };

export interface ConfirmTransferInput {
  ministryInvitationId: MinistryInvitationId;
  userId: UserId;
  /** Must exactly match the destination Church's name (spec §8.7 layer 3). */
  destinationChurchName: string;
  password: string;
  idempotencyKey: string;
  now?: Date;
}

export type ConfirmTransferOutcome =
  | { kind: 'transferred'; destinationVolunteerId: VolunteerId }
  /** Idempotent replay (spec §8.6): the original transfer's result, nothing new written. */
  | { kind: 'already-transferred'; destinationVolunteerId: VolunteerId }
  | { kind: 'password-mismatch' }
  | { kind: 'name-mismatch' }
  | { kind: 'identity-mismatch' }
  | InvitationUnavailableFailure
  | { kind: 'terminal-failure'; reason: 'NO_TRANSFER_NEEDED' };

/**
 * Volunteer Transfer (spec §8), reachable only from invitation redemption
 * (§8.9). `getTransferPreview` backs confirmation layer 2; `confirmTransfer`
 * is layer 3 — name match, then server-side password verification issuing no
 * session, then the single transaction.
 */
export interface IVolunteerTransferManager {
  getTransferPreview(input: GetTransferPreviewInput): Promise<TransferPreview>;
  confirmTransfer(input: ConfirmTransferInput): Promise<ConfirmTransferOutcome>;
}

export interface DbVolunteerTransferManagerDependencies {
  churchRepository: ChurchRepository;
  /** The Church lock, taken first by every acceptance (spec #1545 section 5). */
  churchAccessRepository: Pick<ChurchAccessRepository, 'lockChurch'>;
  identityGateway: RedemptionIdentityGateway;
  invitationRepository: MinistryInvitationRepository;
  notifications: IChurchNotifications<CoreNotificationRequestSchemas>;
  securityLogRepository: SecurityLogRepository;
  unitOfWork: UnitOfWork;
  volunteerRepository: VolunteerRepository;
  volunteerTransferRepository: VolunteerTransferRepository;
  /** Which Modules are on: an answer's facts are told only while its own is. */
  churchModuleRepository: ChurchModuleRepository;
  /** The membership change answers (ADR-0022), as `main/di` injects them. */
  membershipChanges: IMinistryMembershipChange[];
}

export type ResolvedTransferContext =
  | { status: 'unavailable' }
  | { status: 'identity-mismatch' }
  | { status: 'no-transfer-needed' }
  | {
      status: 'ready';
      ministryInvitation: MinistryInvitation;
      /** The intended addressee's own email (spec: existing-member invitations carry the User's email). */
      email: string;
      destinationChurchName: string;
      sourceChurchId: ChurchId;
    };

export interface ResolveTransferContextInput {
  ministryInvitationId: MinistryInvitationId;
  userId: UserId;
  now: Date;
}

export interface RecordMismatchInput {
  churchId: ChurchId;
  ministryInvitationId: MinistryInvitationId;
  userId: UserId;
  correlationId: string;
  now: Date;
}

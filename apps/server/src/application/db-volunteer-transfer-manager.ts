import { NotFoundError } from '@lunalabs/building-blocks';
import { compareInstants, fromDate, nowAsDate } from '@lunalabs/time';
import type { IAvailabilityOpener } from '../domain/contracts/application/availability-opener';
import type { IChurchNotifications } from '../domain/contracts/application/church-notifications';
import type {
  ConfirmTransferInput,
  ConfirmTransferOutcome,
  DbVolunteerTransferManagerDependencies,
  GetTransferPreviewInput,
  IVolunteerTransferManager,
  RecordMismatchInput,
  ResolvedTransferContext,
  ResolveTransferContextInput,
  TransferPreview,
} from '../domain/contracts/application/volunteer-transfer-manager';
import type { ChurchRepository } from '../domain/contracts/infrastructure/church.repository';
import type { MinistryInvitationRepository } from '../domain/contracts/infrastructure/ministry-invitation.repository';
import type { RedemptionIdentityGateway } from '../domain/contracts/infrastructure/redemption-identity-gateway';
import type { SecurityLogRepository } from '../domain/contracts/infrastructure/security-log.repository';
import type { UnitOfWork } from '../domain/contracts/infrastructure/unit-of-work';
import type { VolunteerRepository } from '../domain/contracts/infrastructure/volunteer.repository';
import type { VolunteerTransferRepository } from '../domain/contracts/infrastructure/volunteer-transfer.repository';

/**
 * Volunteer Transfer (spec §8), reachable only from invitation redemption.
 * Layer 2 is `getTransferPreview`; layer 3 is `confirmTransfer` — exact
 * destination-name match, then server-side password verification issuing no
 * session, then the one transaction that retires one profile and births
 * another. A former-Church actor has no input here by construction.
 *
 * The new Ministry Membership runs the availability opener, so a transfer
 * into a Ministry still asking opens the check at once, telling nobody: the
 * joiner is the actor (#1423). The destination Ministry's Schedule locks come
 * first, before any profile or membership row (#1454's order).
 */
export class DbVolunteerTransferManager implements IVolunteerTransferManager {
  private readonly churchRepository: ChurchRepository;
  private readonly identityGateway: RedemptionIdentityGateway;
  private readonly invitationRepository: MinistryInvitationRepository;
  private readonly notifications: IChurchNotifications;
  private readonly securityLogRepository: SecurityLogRepository;
  private readonly unitOfWork: UnitOfWork;
  private readonly volunteerRepository: VolunteerRepository;
  private readonly volunteerTransferRepository: VolunteerTransferRepository;
  private readonly availabilityOpener: IAvailabilityOpener;

  constructor({
    churchRepository,
    identityGateway,
    invitationRepository,
    notifications,
    securityLogRepository,
    unitOfWork,
    volunteerRepository,
    volunteerTransferRepository,
    availabilityOpener,
  }: DbVolunteerTransferManagerDependencies) {
    this.churchRepository = churchRepository;
    this.identityGateway = identityGateway;
    this.invitationRepository = invitationRepository;
    this.notifications = notifications;
    this.securityLogRepository = securityLogRepository;
    this.unitOfWork = unitOfWork;
    this.volunteerRepository = volunteerRepository;
    this.volunteerTransferRepository = volunteerTransferRepository;
    this.availabilityOpener = availabilityOpener;
  }

  async getTransferPreview({
    ministryInvitationId,
    userId,
    now = nowAsDate(),
  }: GetTransferPreviewInput): Promise<TransferPreview> {
    const resolved = await this.resolveTransferContext({
      ministryInvitationId,
      userId,
      now,
    });
    if (resolved.status === 'unavailable') return { kind: 'unavailable' };
    if (resolved.status === 'identity-mismatch') {
      return { kind: 'identity-mismatch' };
    }
    if (resolved.status === 'no-transfer-needed') {
      return { kind: 'no-transfer-needed' };
    }

    const impact = await this.volunteerTransferRepository.getTransferImpact({
      userId,
      sourceChurchId: resolved.sourceChurchId,
      now,
    });
    const sourceChurch = await this.churchRepository.getById({
      id: resolved.sourceChurchId,
    });
    return {
      kind: 'reviewable',
      sourceChurchName: sourceChurch.name,
      sourceChurchTimezone: sourceChurch.timezone,
      destinationChurchName: resolved.destinationChurchName,
      endedMemberships: impact.endedMemberships.map(({ ministryName }) => ({
        ministryName,
      })),
      withdrawnAssignments: impact.withdrawnAssignments.map((assignment) => ({
        eventName: assignment.eventName,
        eventTimeBlockStart: assignment.eventTimeBlockStart,
        roleName: assignment.roleName,
      })),
    };
  }

  async confirmTransfer({
    ministryInvitationId,
    userId,
    destinationChurchName,
    password,
    idempotencyKey,
    now = nowAsDate(),
  }: ConfirmTransferInput): Promise<ConfirmTransferOutcome> {
    const resolved = await this.resolveTransferContext({
      ministryInvitationId,
      userId,
      now,
    });
    if (resolved.status === 'unavailable') {
      // A repeat after a lost answer replays this person's own transfer (#1610).
      const done = await this.volunteerTransferRepository.findTransfer({
        userId,
        ministryInvitationId,
      });
      if (done) {
        return {
          kind: 'already-transferred',
          destinationVolunteerId: done.destinationVolunteerId,
        };
      }
      return { kind: 'terminal-failure', reason: 'INVITATION_UNAVAILABLE' };
    }
    if (resolved.status === 'identity-mismatch') {
      return { kind: 'identity-mismatch' };
    }
    if (resolved.status === 'no-transfer-needed') {
      return { kind: 'terminal-failure', reason: 'NO_TRANSFER_NEEDED' };
    }

    // Layer 3: the destination Church name is typed back verbatim, then the
    // password is proved server-side. Either failure records to the security
    // log and changes nothing.
    if (destinationChurchName.trim() !== resolved.destinationChurchName) {
      await this.recordMismatch({
        churchId: resolved.ministryInvitation.churchId,
        ministryInvitationId,
        userId,
        correlationId: idempotencyKey,
        now,
      });
      return { kind: 'name-mismatch' };
    }
    const passwordValid = await this.identityGateway.verifyPassword({
      email: resolved.email,
      password,
    });
    if (!passwordValid) {
      await this.recordMismatch({
        churchId: resolved.ministryInvitation.churchId,
        ministryInvitationId,
        userId,
        correlationId: idempotencyKey,
        now,
      });
      return { kind: 'password-mismatch' };
    }

    const sourceChurchId = resolved.sourceChurchId;
    const { churchId: destinationChurchId, ministryId } =
      resolved.ministryInvitation;
    const outcome = await this.unitOfWork.run(async (tx) => {
      try {
        await this.availabilityOpener.lockMinistrySchedules({
          churchId: destinationChurchId,
          ministryId,
          tx,
        });
      } catch (error) {
        // An archived Ministry has no Schedule to open; the transfer refuses it.
        if (!(error instanceof NotFoundError)) throw error;
      }
      const executed = await this.volunteerTransferRepository.executeTransfer({
        userId,
        ministryInvitationId,
        sourceChurchId,
        destinationChurchId: resolved.ministryInvitation.churchId,
        confirmedAt: now,
        correlationId: idempotencyKey,
        tx,
      });
      if (executed.kind !== 'transferred') return executed;
      await this.availabilityOpener.open({
        churchId: destinationChurchId,
        ministryId: executed.grantedMembership.ministryId,
        ministryMembershipIds: [
          executed.grantedMembership.ministryMembershipId,
        ],
        path: 'settle',
        tx,
      });
      // Recipients are fixed now: a leader added before delivery is not
      // notified, and the rows roll back with the transfer.
      for (const digest of executed.digests) {
        await this.notifications.enqueue({
          tx,
          kind: digest.kind,
          to: digest.recipientUserIds.map((recipientUserId) => ({
            userId: recipientUserId,
            churchId: sourceChurchId,
          })),
          data: {
            ministryId: digest.ministryId,
            volunteerId: executed.result.sourceVolunteerId,
            transferCorrelationId: idempotencyKey,
          },
        });
      }
      return executed;
    });
    if (outcome.kind === 'terminal-failure') {
      return { kind: 'terminal-failure', reason: 'INVITATION_UNAVAILABLE' };
    }
    return {
      kind: outcome.kind,
      destinationVolunteerId: outcome.result.destinationVolunteerId,
    };
  }

  private async resolveTransferContext({
    ministryInvitationId,
    userId,
    now,
  }: ResolveTransferContextInput): Promise<ResolvedTransferContext> {
    const context =
      await this.invitationRepository.findMinistryInvitationContext({
        ministryInvitationId,
      });
    if (!context) return { status: 'unavailable' };

    const addressed =
      await this.invitationRepository.isInvitationAddressedToUser({
        ministryInvitation: context.ministryInvitation,
        userId,
      });
    if (!addressed) return { status: 'identity-mismatch' };

    const { ministryInvitation } = context;
    if (
      ministryInvitation.status !== 'pending' ||
      compareInstants({
        left: ministryInvitation.expiresAt,
        right: fromDate({ date: now }),
      }) <= 0
    ) {
      return { status: 'unavailable' };
    }

    const activeProfile = await this.volunteerRepository.findByUserIdGlobally({
      userId,
    });
    if (
      !activeProfile ||
      activeProfile.churchId === ministryInvitation.churchId
    ) {
      return { status: 'no-transfer-needed' };
    }

    return {
      status: 'ready',
      ministryInvitation,
      email: context.email,
      destinationChurchName: context.churchName,
      sourceChurchId: activeProfile.churchId,
    };
  }

  private async recordMismatch({
    churchId,
    ministryInvitationId,
    userId,
    correlationId,
    now,
  }: RecordMismatchInput): Promise<void> {
    await this.securityLogRepository.recordIdentityMismatch({
      churchId,
      ministryInvitationId,
      actorId: userId,
      correlationId,
      now,
    });
  }
}

import { NotFoundError } from '@lunalabs/building-blocks';
import { compareInstants, fromDate, nowAsDate } from '@lunalabs/time';
import type { IChurchNotifications } from '../domain/contracts/application/church-notifications';
import type { IMinistryMembershipChange } from '../domain/contracts/application/ministry-membership-change';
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
import type { ChurchAccessRepository } from '../domain/contracts/infrastructure/church-access.repository';
import type { ChurchModuleRepository } from '../domain/contracts/infrastructure/church-module.repository';
import type { MinistryInvitationRepository } from '../domain/contracts/infrastructure/ministry-invitation.repository';
import type { RedemptionIdentityGateway } from '../domain/contracts/infrastructure/redemption-identity-gateway';
import type { SecurityLogRepository } from '../domain/contracts/infrastructure/security-log.repository';
import type { VolunteerRepository } from '../domain/contracts/infrastructure/volunteer.repository';
import type { VolunteerTransferRepository } from '../domain/contracts/infrastructure/volunteer-transfer.repository';
import type {
  TransferredEndPreviewAssignment,
  WithdrawnMinistryAssignments,
} from '../domain/membership-change-facts';
import { isModuleOn } from '../domain/module-state';
import type { CoreNotificationRequestSchemas } from '../domain/notification-kinds';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/**
 * Volunteer Transfer (spec §8), reachable only from invitation redemption.
 * Layer 2 is `getTransferPreview`; layer 3 is `confirmTransfer` — exact
 * destination-name match, then server-side password verification issuing no
 * session, then the one transaction that retires one profile and births
 * another. A former-Church actor has no input here by construction.
 *
 * Both sides go through the membership change answers: the source
 * memberships end as `transferred` (Scheduling withdraws their future
 * Assignments), and the new Ministry Membership starts, so a transfer into a
 * Ministry still asking opens the check at once, telling nobody: the joiner
 * is the actor (#1423). Both Churches are locked first, in ID order, as an
 * Account deletion locks them (spec #1545 sections 4 and 5). The answers'
 * locks on the destination Ministry come next, before any profile or
 * membership row (#1454's order).
 */
export class DbVolunteerTransferManager implements IVolunteerTransferManager {
  private readonly churchRepository: ChurchRepository;
  private readonly churchAccessRepository: Pick<
    ChurchAccessRepository,
    'lockChurch'
  >;
  private readonly identityGateway: RedemptionIdentityGateway;
  private readonly invitationRepository: MinistryInvitationRepository;
  private readonly notifications: IChurchNotifications<CoreNotificationRequestSchemas>;
  private readonly securityLogRepository: SecurityLogRepository;
  private readonly unitOfWork: UnitOfWork;
  private readonly volunteerRepository: VolunteerRepository;
  private readonly volunteerTransferRepository: VolunteerTransferRepository;
  private readonly churchModuleRepository: ChurchModuleRepository;
  private readonly membershipChanges: IMinistryMembershipChange[];

  constructor({
    churchRepository,
    churchAccessRepository,
    identityGateway,
    invitationRepository,
    notifications,
    securityLogRepository,
    unitOfWork,
    volunteerRepository,
    volunteerTransferRepository,
    churchModuleRepository,
    membershipChanges,
  }: DbVolunteerTransferManagerDependencies) {
    this.churchRepository = churchRepository;
    this.churchAccessRepository = churchAccessRepository;
    this.identityGateway = identityGateway;
    this.invitationRepository = invitationRepository;
    this.notifications = notifications;
    this.securityLogRepository = securityLogRepository;
    this.unitOfWork = unitOfWork;
    this.volunteerRepository = volunteerRepository;
    this.volunteerTransferRepository = volunteerTransferRepository;
    this.churchModuleRepository = churchModuleRepository;
    this.membershipChanges = membershipChanges;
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
    });
    const modulesOn = await this.churchModuleRepository.listOn({
      churchId: resolved.sourceChurchId,
    });
    const withdrawnAssignments: TransferredEndPreviewAssignment[] = [];
    if (impact.sourceVolunteerId) {
      const at = fromDate({ date: now });
      for (const answer of this.membershipChanges) {
        if (!isModuleOn({ module: answer.module, modulesOn })) continue;
        const previewed = await answer.previewTransferredEnd({
          volunteerId: impact.sourceVolunteerId,
          at,
        });
        withdrawnAssignments.push(...previewed);
      }
    }
    const sourceChurch = await this.churchRepository.getById({
      id: resolved.sourceChurchId,
    });
    return {
      kind: 'reviewable',
      sourceChurchName: sourceChurch.name,
      sourceChurchTimezone: sourceChurch.timezone,
      sourceModulesOn: modulesOn,
      destinationChurchName: resolved.destinationChurchName,
      endedMemberships: impact.endedMemberships.map(({ ministryName }) => ({
        ministryName,
      })),
      withdrawnAssignments: withdrawnAssignments.map((assignment) => ({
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
    const confirmedAt = fromDate({ date: now });
    const outcome = await this.unitOfWork.run(async (tx) => {
      const churchIds =
        sourceChurchId < destinationChurchId
          ? [sourceChurchId, destinationChurchId]
          : [destinationChurchId, sourceChurchId];
      for (const churchId of churchIds) {
        await this.churchAccessRepository.lockChurch({ churchId, tx });
      }
      try {
        for (const answer of this.membershipChanges) {
          await answer.lock({ churchId: destinationChurchId, ministryId, tx });
        }
      } catch (error) {
        // An archived Ministry has no Schedule to open; the transfer refuses it.
        if (!(error instanceof NotFoundError)) throw error;
      }
      const withdrawn: WithdrawnMinistryAssignments[] = [];
      // The former Church's state decides what its leaders are told.
      const modulesOn = await this.churchModuleRepository.listOn({
        churchId: sourceChurchId,
        tx,
      });
      const anyModuleTells = this.membershipChanges.some(({ module }) =>
        isModuleOn({ module, modulesOn }),
      );
      const told: WithdrawnMinistryAssignments[] = [];
      const executed = await this.volunteerTransferRepository.executeTransfer({
        userId,
        ministryInvitationId,
        sourceChurchId,
        destinationChurchId: resolved.ministryInvitation.churchId,
        confirmedAt: now,
        correlationId: idempotencyKey,
        endMemberships: async ({ volunteerId, memberships }) => {
          for (const {
            membershipId,
            ministryId: endedMinistryId,
          } of memberships) {
            for (const answer of this.membershipChanges) {
              const facts = await answer.apply({
                churchId: sourceChurchId,
                membership: {
                  membershipId,
                  ministryId: endedMinistryId,
                  subjectUserId: userId,
                },
                change: {
                  kind: 'ended',
                  reason: 'transferred',
                  volunteerId,
                  correlationId: idempotencyKey,
                },
                at: confirmedAt,
                tx,
              });
              const ended = facts.withdrawn ?? [];
              withdrawn.push(...ended);
              if (isModuleOn({ module: answer.module, modulesOn })) {
                told.push(...ended);
              }
            }
          }
          return withdrawn;
        },
        tx,
      });
      if (executed.kind !== 'transferred') return executed;
      const { ministryMembershipId, ministryId: grantedMinistryId } =
        executed.grantedMembership;
      for (const answer of this.membershipChanges) {
        await answer.apply({
          churchId: destinationChurchId,
          membership: {
            membershipId: ministryMembershipId,
            ministryId: grantedMinistryId,
            subjectUserId: userId,
          },
          change: { kind: 'started' },
          at: confirmedAt,
          tx,
        });
      }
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
            // Saved now: the digest's details never read Scheduling.
            ...(anyModuleTells && {
              withdrawnAssignments: told
                .filter(({ ministryId }) => ministryId === digest.ministryId)
                .flatMap(({ assignments }) => assignments),
            }),
          },
          named: { mover: userId },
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

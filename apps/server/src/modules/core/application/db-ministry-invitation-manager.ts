import type { AppConfig } from '@church/app-config';
import { NotFoundError } from '@lunalabs/building-blocks';
import {
  addMilliseconds,
  compareInstants,
  fromDate,
  type Instant,
  nowAsDate,
  now as nowInstant,
  toDate,
} from '@lunalabs/time';
import type { IAuthorityManager } from '../domain/contracts/application/authority-manager';
import type { ChurchIdentitySnapshotter } from '../domain/contracts/application/church-identity-snapshotter';
import type { IChurchNotifications } from '../domain/contracts/application/church-notifications';
import type {
  AdminInvitation,
  ChurchInvitationResend,
  DbMinistryInvitationManagerDependencies,
  EnqueueMemberNotificationInput,
  EnsureMintableScopeInput,
  EnsureOfferAuthorityInput,
  EnsureResendAllowedInput,
  ExpiryFromInput,
  GetMinistryInvitationDeliveryStatusInput,
  IMinistryInvitationManager,
  LockActiveMinistryForMintInput,
  MayChangeAdminOffersInput,
  MinistryInvitationDeliveryStatus,
  MintAdminInvitationInput,
  MintChainedInput,
  MintForMemberInput,
  MintMinistryInvitationInput,
  ResendChurchInvitationInput,
  ResendMinistryInvitationInput,
  ResolveChainedChurchInvitationInput,
  RevokeChurchInvitationInput,
  RevokeMinistryInvitationInput,
} from '../domain/contracts/application/ministry-invitation-manager';
import type { MinistryRepository } from '../domain/contracts/infrastructure/ministry.repository';
import type {
  ChurchInvitationSummary,
  LockChurchInvitationInput,
  LockedChurchInvitation,
  MinistryInvitationRepository,
} from '../domain/contracts/infrastructure/ministry-invitation.repository';
import type { RoleRepository } from '../domain/contracts/infrastructure/role.repository';
import type { MinistryInvitation } from '../domain/entities/ministry-invitation';
import { AddChurchMemberInsteadError } from '../domain/errors/add-church-member-instead';
import { InsufficientInvitationAuthorityError } from '../domain/errors/insufficient-invitation-authority';
import { InvalidInvitationRoleError } from '../domain/errors/invalid-invitation-role';
import { InvitationNotPendingError } from '../domain/errors/invitation-not-pending';
import { InvitationRoleRequiredError } from '../domain/errors/invitation-role-required';
import { InviteeAlreadyChurchMemberError } from '../domain/errors/invitee-already-church-member';
import { InviteeAlreadyMinistryMemberError } from '../domain/errors/invitee-already-ministry-member';
import { MinistryInvitationNotFoundError } from '../domain/errors/ministry-invitation-not-found';
import { MissingOutboxDeliveryRecordError } from '../domain/errors/missing-outbox-delivery-record';
import { PendingChurchInvitationExistsError } from '../domain/errors/pending-church-invitation-exists';
import { PendingMinistryInvitationExistsError } from '../domain/errors/pending-ministry-invitation-exists';
import { ResendCooldownActiveError } from '../domain/errors/resend-cooldown-active';
import { ResendDailyCapExceededError } from '../domain/errors/resend-daily-cap-exceeded';
import type { CoreNotificationRequestSchemas } from '../domain/notification-kinds';
import { normalizeInvitationEmail } from '../domain/services/invitations/normalize-invitation-email';
import {
  hasResendDailyCapExceeded,
  isResendCooldownActive,
  nextResendThrottleState,
} from '../domain/services/invitations/resend-throttle';
import type { ResendThrottleState } from '../domain/services/invitations/resend-throttle.types';
import { revokeChurchOffer, revokeMinistryHalf } from './invitation-revocation';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export class DbMinistryInvitationManager implements IMinistryInvitationManager {
  private readonly repo: MinistryInvitationRepository;
  private readonly roleRepository: RoleRepository;
  private readonly ministryRepository: MinistryRepository;
  private readonly churchAccessRepository: DbMinistryInvitationManagerDependencies['churchAccessRepository'];
  private readonly authorityManager: IAuthorityManager;
  private readonly unitOfWork: UnitOfWork;
  private readonly notifications: IChurchNotifications<CoreNotificationRequestSchemas>;
  private readonly churchIdentity: ChurchIdentitySnapshotter;

  private readonly invitationTtlMs: number;
  /** A paired invitation follows its Church half's lifetime. */
  private readonly churchInvitationTtlMs: number;
  private readonly resendPolicy: AppConfig['invitationResend'];

  constructor({
    repo,
    roleRepository,
    ministryRepository,
    churchAccessRepository,
    authorityManager,
    unitOfWork,
    notifications,
    churchIdentity,
    config,
  }: DbMinistryInvitationManagerDependencies) {
    this.repo = repo;
    this.roleRepository = roleRepository;
    this.ministryRepository = ministryRepository;
    this.churchAccessRepository = churchAccessRepository;
    this.authorityManager = authorityManager;
    this.unitOfWork = unitOfWork;
    this.notifications = notifications;
    this.churchIdentity = churchIdentity;
    const { ministryInvitation, churchInvitation, invitationResend } = config;
    this.invitationTtlMs = ministryInvitation.ttlMs;
    this.churchInvitationTtlMs = churchInvitation.ttlMs;
    this.resendPolicy = invitationResend;
  }

  async mint(input: MintMinistryInvitationInput): Promise<MinistryInvitation> {
    const { churchId, ministryId, inviterId, ministryAccessLevel, actor } =
      input;
    const email = normalizeInvitationEmail({ email: input.email });
    const roleIds = [...new Set(input.roleIds)];

    await this.ensureMintableScope({
      churchId,
      ministryId,
      callerId: inviterId,
      actor,
    });
    await this.ensureOfferAuthority({
      churchId,
      ministryId,
      callerId: inviterId,
      actor,
      ministryAccessLevel,
    });

    return this.unitOfWork.run(async (tx) => {
      // Lock order shared with the admin invite: Church, Church/address, then
      // Ministry/address, then rows. Every recheck below runs under them. The
      // Church first, as Account deletion takes it, so its clean-up never
      // passes an invitation still being written.
      await this.churchAccessRepository.lockChurch({ churchId, tx });
      await this.repo.acquireChurchOfferLock({ churchId, email, tx });
      await this.repo.acquireMintLock({ ministryId, email, tx });
      await this.lockActiveMinistry({ churchId, ministryId, tx });
      // Leading without serving is valid; serving needs a Role.
      if (ministryAccessLevel === 'volunteer' && roleIds.length === 0) {
        throw new InvitationRoleRequiredError();
      }

      // Only active Roles of this Ministry; share-locked so a concurrent Role
      // archive cannot slip between this check and the invitation write.
      const activeRoles = await this.roleRepository.lockActiveForUse({
        churchId,
        ministryId,
        roleIds,
        tx,
      });
      const validRoleIds = new Set<string>(activeRoles.map((role) => role.id));
      if (!roleIds.every((roleId) => validRoleIds.has(roleId))) {
        throw new InvalidInvitationRoleError();
      }

      const inviteeUserId = await this.repo.findChurchMemberByEmail({
        churchId,
        email,
        tx,
      });
      if (
        inviteeUserId &&
        (await this.repo.hasActiveMinistryMembership({
          churchId,
          ministryId,
          userId: inviteeUserId,
          tx,
        }))
      ) {
        throw new InviteeAlreadyMinistryMemberError();
      }

      // Stored pending is a duplicate even past its expiry; never refreshed here.
      const existing = await this.repo.findPendingForAddress({
        churchId,
        ministryId,
        email,
        tx,
      });
      if (existing) {
        throw new PendingMinistryInvitationExistsError({
          existingInvitation: existing,
        });
      }

      if (inviteeUserId) {
        // ADR-0019: a Church Member is added instead, unless they volunteer in
        // another Church: no add can reach them, so they get the invitation and
        // accept it as a Volunteer Transfer (#1611).
        const elsewhere = await this.repo.volunteersInAnotherChurch({
          churchId,
          userId: inviteeUserId,
          tx,
        });
        if (!elsewhere) throw new AddChurchMemberInsteadError();
        return this.mintForMember({
          ...input,
          email,
          roleIds,
          inviteeUserId,
          tx,
        });
      }

      return this.mintChained({ ...input, email, roleIds, tx });
    });
  }

  /** Validity restarts from `from` (default now) for one lifetime. */
  private expiryFrom({
    milliseconds,
    from = nowInstant(),
  }: ExpiryFromInput): Instant {
    return addMilliseconds({ instant: from, milliseconds });
  }

  async mintAdmin(input: MintAdminInvitationInput): Promise<AdminInvitation> {
    const { churchId, inviterId } = input;
    const email = normalizeInvitationEmail({ email: input.email });

    return this.unitOfWork.run(async (tx) => {
      // The Church first, as in `mint`.
      await this.churchAccessRepository.lockChurch({ churchId, tx });
      await this.repo.acquireChurchOfferLock({ churchId, email, tx });
      // Row-locked first: a racing acceptance commits before the member check
      // below, so a completed offer is never upgraded or duplicated.
      const existing = await this.repo.findPendingChurchInvitationByEmail({
        churchId,
        email,
        tx,
      });
      if (await this.repo.findChurchMemberByEmail({ churchId, email, tx })) {
        throw new InviteeAlreadyChurchMemberError();
      }
      // Stored pending admin is a duplicate even past its expiry; never a resend.
      if (existing?.churchAccessLevel === 'admin') {
        throw new PendingChurchInvitationExistsError();
      }

      let churchInvitationId: string;
      let expiresAt: Date;
      if (existing) {
        // A real upgrade is a newly issued offer: Church validity restarts and
        // every pending half aligns to it; resend counters are untouched.
        churchInvitationId = existing.id;
        expiresAt = toDate({
          instant: this.expiryFrom({
            milliseconds: this.churchInvitationTtlMs,
          }),
        });
        await this.repo.upgradeChurchInvitationToAdmin({
          churchId,
          churchInvitationId,
          tx,
        });
        await this.repo.alignPairedExpiry({
          churchId,
          churchInvitationId,
          expiresAt,
          tx,
        });
        await this.repo.supersedeUnsentChainedOutbox({
          churchId,
          churchInvitationId,
          tx,
        });
      } else {
        const created = await this.repo.createChurchInvitation({
          churchId,
          email,
          inviterId,
          churchAccessLevel: 'admin',
          tx,
        });
        churchInvitationId = created.id;
        expiresAt = created.expiresAt;
      }

      // One T1 for the whole offer, admin access plus any retained halves.
      await this.repo.enqueueOutboxMessage({
        churchId,
        kind: 'invitation.church-bootstrap',
        payload: {
          churchInvitationId,
          ...(await this.churchIdentity.snapshot({ churchId, tx })),
        },
        correlationId: crypto.randomUUID(),
        scheduledFor: nowAsDate(),
        tx,
      });

      return {
        churchInvitationId,
        expiresAt: fromDate({ date: expiresAt }),
        outcome: existing ? 'upgraded' : 'created',
      };
    });
  }

  async resendChurch(
    input: ResendChurchInvitationInput,
  ): Promise<ChurchInvitationResend | null> {
    const { churchId, churchInvitationId } = input;
    return this.unitOfWork.run(async (tx) => {
      // Lock order: Church, Church Invitation row, then its Ministry Invitation rows.
      await this.churchAccessRepository.lockChurch({ churchId, tx });
      const parent = await this.lockChurchRow({
        churchId,
        churchInvitationId,
        tx,
      });
      if (!parent) return null;
      if (parent.status !== 'pending') throw new InvitationNotPendingError();

      const now = nowInstant();
      const throttleState: ResendThrottleState = {
        lastResendAt: parent.lastResendAt,
        resendCount: parent.resendCount,
        resendWindowStartedAt: parent.resendWindowStartedAt,
      };
      this.ensureResendAllowed({ throttleState, now });

      const expiresAt = this.expiryFrom({
        from: now,
        milliseconds: this.churchInvitationTtlMs,
      });
      const aligned = await this.repo.alignPairedExpiry({
        churchId,
        churchInvitationId,
        expiresAt: toDate({ instant: expiresAt }),
        tx,
      });
      if (!aligned) throw new InvitationNotPendingError();
      const next = nextResendThrottleState({
        state: throttleState,
        policy: this.resendPolicy,
        now,
      });
      await this.repo.applyChurchResend({
        churchId,
        churchInvitationId,
        throttle: {
          lastResendAt: toDate({ instant: next.lastResendAt }),
          resendCount: next.resendCount,
          resendWindowStartedAt: toDate({
            instant: next.resendWindowStartedAt,
          }),
        },
        tx,
      });
      // One T1 for the whole offer, however many halves it retains.
      await this.repo.enqueueOutboxMessage({
        churchId,
        kind: 'invitation.church-bootstrap',
        payload: {
          churchInvitationId,
          ...(await this.churchIdentity.snapshot({ churchId, tx })),
        },
        correlationId: crypto.randomUUID(),
        scheduledFor: nowAsDate(),
        tx,
      });
      return { churchInvitationId, expiresAt };
    });
  }

  async revokeChurch(input: RevokeChurchInvitationInput): Promise<boolean> {
    const { churchId, churchInvitationId, callerId } = input;
    return this.unitOfWork.run(async (tx) => {
      // Lock order: Church, Church Invitation row, then its Ministry Invitation rows.
      // The Church first, as Account deletion takes it: revoking writes the
      // caller's User ID, which waits on a deletion's lock on that User.
      await this.churchAccessRepository.lockChurch({ churchId, tx });
      const parent = await this.lockChurchRow({
        churchId,
        churchInvitationId,
        tx,
      });
      if (!parent) return false;
      const revoked = await revokeChurchOffer({
        repo: this.repo,
        churchId,
        churchInvitationId,
        revocation: { actorId: callerId, at: nowAsDate(), reason: 'manual' },
        tx,
      });
      if (!revoked) throw new InvitationNotPendingError();
      return true;
    });
  }

  async resend(
    input: ResendMinistryInvitationInput,
  ): Promise<MinistryInvitation> {
    const { churchId, ministryId, ministryInvitationId, callerId, actor } =
      input;

    await this.ensureMintableScope({
      churchId,
      ministryId,
      callerId,
      actor,
    });

    return this.unitOfWork.run(async (tx) => {
      // Lock order: Church, Ministry, Church Invitation row, then Ministry
      // Invitation rows. Facts are re-read under the locks. The Church first,
      // as Account deletion takes it, so a resend it would miss waits for it.
      await this.churchAccessRepository.lockChurch({ churchId, tx });
      await this.lockActiveMinistry({ churchId, ministryId, tx });
      // Scope first: Access Level, Ministry and pairing never change, so an
      // unlocked read decides authority without revealing lifecycle facts.
      const target = await this.repo.findById({
        churchId,
        ministryInvitationId,
        tx,
      });
      if (!target || target.ministryId !== ministryId) {
        throw new MinistryInvitationNotFoundError();
      }
      await this.ensureOfferAuthority({
        churchId,
        ministryId,
        callerId,
        actor,
        ministryAccessLevel: target.ministryAccessLevel,
        tx,
      });
      const { churchInvitationId } = target;
      const parent = churchInvitationId
        ? await this.repo.lockChurchInvitation({
            churchId,
            churchInvitationId,
            tx,
          })
        : null;
      if (churchInvitationId && parent?.status !== 'pending') {
        throw new InvitationNotPendingError();
      }
      const existing = await this.repo.lockMinistryInvitation({
        churchId,
        ministryInvitationId,
        tx,
      });
      if (existing?.status !== 'pending') throw new InvitationNotPendingError();
      const changesAdminOffers = await this.mayChangeAdminOffers({
        churchId,
        callerId,
        actor,
        tx,
      });
      // A leader's resend never touches an Administrador offer (#1597).
      const leaderResendsAdminOffer =
        parent?.churchAccessLevel === 'admin' && !changesAdminOffers;

      const now = nowInstant();
      const throttleState: ResendThrottleState = {
        lastResendAt: existing.lastResendAt,
        resendCount: existing.resendCount,
        resendWindowStartedAt: existing.resendWindowStartedAt,
      };
      this.ensureResendAllowed({ throttleState, now });

      if (
        leaderResendsAdminOffer &&
        compareInstants({ left: existing.expiresAt, right: now }) <= 0
      ) {
        // Only an admin may revive the expired offer this half is part of.
        throw new InvitationNotPendingError();
      }
      const expiresAt = leaderResendsAdminOffer
        ? existing.expiresAt
        : this.expiryFrom({
            from: now,
            milliseconds: churchInvitationId
              ? this.churchInvitationTtlMs
              : this.invitationTtlMs,
          });
      // The parent and every still-pending half restart together, so none
      // outlives another; their own resend counters stay untouched.
      if (churchInvitationId && !leaderResendsAdminOffer) {
        const aligned = await this.repo.alignPairedExpiry({
          churchId,
          churchInvitationId,
          expiresAt: toDate({ instant: expiresAt }),
          tx,
        });
        if (!aligned) throw new InvitationNotPendingError();
      }
      const nextThrottle = nextResendThrottleState({
        state: throttleState,
        policy: this.resendPolicy,
        now,
      });
      const invitation = await this.repo.applyResend({
        churchId,
        ministryInvitation: existing,
        expiresAt: toDate({ instant: expiresAt }),
        throttle: {
          lastResendAt: toDate({ instant: nextThrottle.lastResendAt }),
          resendCount: nextThrottle.resendCount,
          resendWindowStartedAt: toDate({
            instant: nextThrottle.resendWindowStartedAt,
          }),
        },
        tx,
      });

      // A resend is a new intended delivery: a new row, never a retry.
      if (
        churchInvitationId &&
        parent?.churchAccessLevel === 'admin' &&
        !leaderResendsAdminOffer
      ) {
        // An upgraded offer's one T1 names the admin grant and every half.
        await this.repo.enqueueOutboxMessage({
          churchId,
          kind: 'invitation.church-bootstrap',
          payload: {
            churchInvitationId,
            ...(await this.churchIdentity.snapshot({ churchId, tx })),
          },
          correlationId: crypto.randomUUID(),
          scheduledFor: nowAsDate(),
          tx,
        });
      } else if (invitation.inviteeUserId) {
        await this.enqueueMemberNotification({
          churchId,
          userId: invitation.inviteeUserId,
          ministryInvitationId: invitation.id,
          inviterId: invitation.inviterId,
          tx,
        });
      } else {
        await this.repo.enqueueOutboxMessage({
          churchId,
          kind: 'invitation.chained',
          payload: {
            ministryInvitationId: invitation.id,
            ...(await this.churchIdentity.snapshot({ churchId, tx })),
          },
          correlationId: crypto.randomUUID(),
          scheduledFor: nowAsDate(),
          tx,
        });
      }

      return invitation;
    });
  }

  async revoke(input: RevokeMinistryInvitationInput): Promise<void> {
    const { churchId, ministryId, ministryInvitationId, callerId, actor } =
      input;

    await this.ensureMintableScope({
      churchId,
      ministryId,
      callerId,
      actor,
    });

    await this.unitOfWork.run(async (tx) => {
      // Same lock order as resend: Church, Ministry, Church Invitation, then halves.
      await this.churchAccessRepository.lockChurch({ churchId, tx });
      await this.lockActiveMinistry({ churchId, ministryId, tx });
      const target = await this.repo.findById({
        churchId,
        ministryInvitationId,
        tx,
      });
      if (!target || target.ministryId !== ministryId) {
        throw new MinistryInvitationNotFoundError();
      }
      await this.ensureOfferAuthority({
        churchId,
        ministryId,
        callerId,
        actor,
        ministryAccessLevel: target.ministryAccessLevel,
        tx,
      });
      const changesAdminOffers = await this.mayChangeAdminOffers({
        churchId,
        callerId,
        actor,
        tx,
      });
      const revoked = await revokeMinistryHalf({
        repo: this.repo,
        churchId,
        ministryInvitationId,
        churchInvitationId: target.churchInvitationId,
        revocation: { actorId: callerId, at: nowAsDate(), reason: 'manual' },
        revokedByLeader: !changesAdminOffers,
        tx,
      });
      if (!revoked) throw new InvitationNotPendingError();
    });
  }

  /**
   * A Church target is an admin offer, the only Church row the list shows;
   * a member-level parent is reached through its Ministry halves instead.
   */
  private async lockChurchRow(
    input: LockChurchInvitationInput,
  ): Promise<LockedChurchInvitation | null> {
    const row = await this.repo.lockChurchInvitation(input);
    return row?.churchAccessLevel === 'admin' ? row : null;
  }

  /**
   * Both `mint` and `resend` enqueue exactly one outbox message before
   * returning, so a `null` read here would mean the row that was just
   * committed is missing — an invariant violation, not a valid API state.
   */
  async getDeliveryStatus(
    input: GetMinistryInvitationDeliveryStatusInput,
  ): Promise<MinistryInvitationDeliveryStatus> {
    const { churchId, ministryInvitationId } = input;
    const status = await this.repo.findLatestStatusForMinistryInvitation({
      churchId,
      ministryInvitationId,
    });
    if (status == null) {
      throw new MissingOutboxDeliveryRecordError({ ministryInvitationId });
    }
    // 'processing' is a transient infrastructure detail (the worker is
    // mid-send) — the API's vocabulary treats it the same as 'pending'.
    return status === 'processing' ? 'pending' : status;
  }

  /** An existing Church Member's invitation is a Notification: email + inbox. */
  private async enqueueMemberNotification({
    churchId,
    userId,
    ministryInvitationId,
    inviterId,
    tx,
  }: EnqueueMemberNotificationInput): Promise<void> {
    await this.notifications.enqueue({
      tx,
      kind: 'ministry_invitation',
      to: [{ userId, churchId }],
      data: { ministryInvitationId },
      named: { inviter: inviterId },
    });
  }

  private async mintForMember({
    churchId,
    ministryId,
    ministryAccessLevel,
    inviterId,
    inviteeUserId,
    roleIds,
    tx,
  }: MintForMemberInput): Promise<MinistryInvitation> {
    const invitation = await this.repo.create({
      churchId,
      ministryId,
      ministryAccessLevel,
      inviterId,
      inviteeUserId,
      roleIds,
      expiresAt: toDate({
        instant: this.expiryFrom({ milliseconds: this.invitationTtlMs }),
      }),
      tx,
    });
    await this.enqueueMemberNotification({
      churchId,
      userId: inviteeUserId,
      ministryInvitationId: invitation.id,
      inviterId,
      tx,
    });
    return invitation;
  }

  private async mintChained(
    input: MintChainedInput,
  ): Promise<MinistryInvitation> {
    const {
      churchId,
      ministryId,
      ministryAccessLevel,
      inviterId,
      email,
      roleIds,
      tx,
    } = input;

    const churchInvitationSummary = await this.resolveChainedChurchInvitation({
      churchId,
      email,
      inviterId,
      actor: input.actor,
      tx,
    });

    const invitation = await this.repo.create({
      churchId,
      ministryId,
      ministryAccessLevel,
      inviterId,
      churchInvitationId: churchInvitationSummary.id,
      roleIds,
      expiresAt: churchInvitationSummary.expiresAt,
      tx,
    });

    await this.repo.enqueueOutboxMessage({
      churchId,
      kind: 'invitation.chained',
      payload: {
        ministryInvitationId: invitation.id,
        churchInvitationId: churchInvitationSummary.id,
        ...(await this.churchIdentity.snapshot({ churchId, tx })),
      },
      correlationId: crypto.randomUUID(),
      scheduledFor: nowAsDate(),
      tx,
    });

    return invitation;
  }

  private async resolveChainedChurchInvitation(
    input: ResolveChainedChurchInvitationInput,
  ): Promise<ChurchInvitationSummary> {
    const { churchId, email, inviterId, actor, tx } = input;
    const existing = await this.repo.findPendingChurchInvitationByEmail({
      churchId,
      email,
      tx,
    });
    if (!existing) {
      return this.repo.createChurchInvitation({
        churchId,
        email,
        inviterId,
        churchAccessLevel: 'member',
        tx,
      });
    }
    const now = nowInstant();
    const expired =
      compareInstants({
        left: fromDate({ date: existing.expiresAt }),
        right: now,
      }) <= 0;
    if (!expired) return existing;
    // Only an admin revives an expired Administrador offer (#1597).
    if (
      existing.churchAccessLevel === 'admin' &&
      !(await this.mayChangeAdminOffers({
        churchId,
        callerId: inviterId,
        actor,
        tx,
      }))
    )
      throw new PendingChurchInvitationExistsError();
    // An expired pending Church offer is reissued with the new half, the
    // same paired-expiry rule an admin upgrade applies (Spec 15).
    const expiresAt = toDate({
      instant: this.expiryFrom({
        from: now,
        milliseconds: this.churchInvitationTtlMs,
      }),
    });
    await this.repo.alignPairedExpiry({
      churchId,
      churchInvitationId: existing.id,
      expiresAt,
      tx,
    });
    return { ...existing, expiresAt };
  }

  /**
   * A nonexistent Ministry, one outside the Active Church, and one the
   * caller has no authority to manage are deliberately indistinguishable —
   * all three throw the same `MinistryInvitationNotFoundError` so nobody can
   * map another congregation's structure by probing.
   */
  /** No new invitation into an archived Ministry, even one archived concurrently. */
  private async lockActiveMinistry({
    churchId,
    ministryId,
    tx,
  }: LockActiveMinistryForMintInput): Promise<void> {
    try {
      await this.ministryRepository.lockActive({
        churchId,
        ministryId,
        strength: 'share',
        tx,
      });
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw new MinistryInvitationNotFoundError();
      }
      throw error;
    }
  }

  private async ensureMintableScope(
    input: EnsureMintableScopeInput,
  ): Promise<void> {
    const { churchId, ministryId, callerId, actor } = input;

    try {
      await this.ministryRepository.getById({ churchId, id: ministryId });
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw new MinistryInvitationNotFoundError();
      }
      throw error;
    }

    const { allowed } = await this.authorityManager.decidePermission({
      churchId,
      userId: callerId,
      actor,
      question: {
        permission: 'core:invitations.view',
        record: { churchId, ministryId },
      },
      scope: 'object',
    });
    if (!allowed) throw new MinistryInvitationNotFoundError();
  }

  /** An Administrador offer has no Ministry, so a Ministry leader never changes one. */
  private async mayChangeAdminOffers({
    churchId,
    callerId,
    actor,
    tx,
  }: MayChangeAdminOffersInput): Promise<boolean> {
    const { allowed } = await this.authorityManager.decidePermission({
      churchId,
      userId: callerId,
      actor,
      question: {
        permission: 'core:invitations.change',
        record: { churchId, ministryId: null, ministryAccessLevel: null },
      },
      tx,
    });
    return allowed;
  }

  /** Within a manageable Ministry, a leader handles volunteer-level offers only. */
  private async ensureOfferAuthority(
    input: EnsureOfferAuthorityInput,
  ): Promise<void> {
    const { churchId, callerId, actor, ministryId, ministryAccessLevel, tx } =
      input;
    const [allowed] = await this.authorityManager.canManageInvitations({
      churchId,
      userId: callerId,
      actor,
      invitations: [{ ministryId, ministryAccessLevel }],
      tx,
    });
    if (!allowed) throw new InsufficientInvitationAuthorityError();
  }

  private ensureResendAllowed(input: EnsureResendAllowedInput): void {
    const { throttleState, now } = input;
    if (
      isResendCooldownActive({
        state: throttleState,
        policy: this.resendPolicy,
        now,
      })
    ) {
      throw new ResendCooldownActiveError();
    }
    if (
      hasResendDailyCapExceeded({
        state: throttleState,
        policy: this.resendPolicy,
        now,
      })
    ) {
      throw new ResendDailyCapExceededError();
    }
  }
}

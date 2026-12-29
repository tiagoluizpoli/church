import { compareInstants, fromDate, nowAsDate, toDate } from '@lunalabs/time';
import { ChurchInvitationId } from '../domain/branded-ids/church-invitation-id';
import type { VolunteerId } from '../domain/branded-ids/volunteer-id';
import type { IInvitationVerificationCodeManager } from '../domain/contracts/application/invitation-verification-code-manager';
import type { IMinistryMembershipChange } from '../domain/contracts/application/ministry-membership-change';
import type {
  AcceptChurchHalfInput,
  AcceptChurchInvitationInput,
  AcceptChurchInvitationOutcome,
  AcceptExistingMemberInput,
  AcceptExistingMemberOutcome,
  AcceptedBundle,
  AcceptPendingMinistryInvitationInput,
  AcceptReviewedBundleInput,
  AdmitNewPersonInput,
  AdmittedNewPerson,
  AuthenticatedInvitationStatus,
  ChurchAcceptanceResult,
  ChurchInvitationReviewStatus,
  ChurchOnlyOutcomeInput,
  ChurchOnlyRedemptionOutcome,
  ClassifyIdentityFailureInput,
  DbRedemptionManagerDependencies,
  DeclineChurchInvitationInput,
  DeclineChurchInvitationOutcome,
  DeclineInvitationInput,
  DeclineInvitationOutcome,
  EnsureChurchInvitationPendingInput,
  EnsureChurchMemberInput,
  GetAuthenticatedInvitationStatusInput,
  GetChurchInvitationReviewStatusInput,
  GetDebugInvitationLinkInput,
  GetDebugVerificationCodeInput,
  GetPublicRedemptionPreviewInput,
  IRedemptionManager,
  IsInvitationRedeemableInput,
  IsUnexpiredInput,
  LockInvitedSchedulesInput,
  MinistryGrantFailureInput,
  OpenGrantedChecksInput,
  PublicRedemptionPreview,
  RedeemNewUserInput,
  RedeemNewUserOutcome,
  ReplayCommittedInput,
  RequestRedemptionCodeInput,
  ResolveChurchInvitationInput,
  ResolvedChurchInvitation,
  ResolvedInvitationContext,
  ResolveInvitationContextInput,
} from '../domain/contracts/application/redemption-manager';
import type { ChurchRepository } from '../domain/contracts/infrastructure/church.repository';
import type { ChurchAccessRepository } from '../domain/contracts/infrastructure/church-access.repository';
import type { InvitationVerificationCodeRepository } from '../domain/contracts/infrastructure/invitation-verification-code.repository';
import type { MinistryInvitationRepository } from '../domain/contracts/infrastructure/ministry-invitation.repository';
import type {
  AcceptedMinistryGrant,
  RedemptionRepository,
} from '../domain/contracts/infrastructure/redemption.repository';
import type { RedemptionFailureLog } from '../domain/contracts/infrastructure/redemption-failure-log';
import type {
  RedemptionIdentityGateway,
  RejectChurchInvitationInput,
} from '../domain/contracts/infrastructure/redemption-identity-gateway';
import type { SecurityLogRepository } from '../domain/contracts/infrastructure/security-log.repository';
import type { VerificationCodeInspector } from '../domain/contracts/infrastructure/verification-code-inspector';
import { CrossChurchVolunteerConflictError } from '../domain/errors/cross-church-volunteer-conflict';
import { InvitationNotPendingError } from '../domain/errors/invitation-not-pending';
import { MinistryGrantWithoutChurchMembershipError } from '../domain/errors/ministry-grant-without-church-membership';
import { PendingMinistryInvitationNotFoundError } from '../domain/errors/pending-ministry-invitation-not-found';
import { VerificationCodeError } from '../domain/errors/verification-code-error';
import { maskEmail } from '../domain/services/invitations/mask-email';
import { reviewTokenFor } from '../domain/services/invitations/redemption-review-token';
import type { StoredRedemption } from '../domain/stored-redemption';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

/** Marks a throw from the Ministry grant step, so the rollback reports it as such. */
class MinistryGrantFailure extends Error {
  constructor({ cause }: MinistryGrantFailureInput) {
    super('Ministry grant failed during new-person admission.', { cause });
  }
}

/** Marks a throw from Better Auth's Church-half acceptance, so it reports as identity. */
class IdentityAcceptFailure extends Error {
  constructor({ cause }: MinistryGrantFailureInput) {
    super('Church Invitation acceptance failed.', { cause });
  }
}

/** The bundle no longer matches the recipient's review: nothing is granted. */
class ReviewedOfferChanged extends Error {
  constructor() {
    super('The reviewed invitation offer changed before acceptance.');
  }
}

/** Marks a throw from Better Auth's Church-half rejection, so the decline reports it as such. */
class IdentityRejectFailure extends Error {
  constructor({ cause }: MinistryGrantFailureInput) {
    super('Church Invitation rejection failed during decline.', { cause });
  }
}

/** Pending and not yet past its `expiresAt` — the shared gate every redemption path checks before proceeding. */
function isInvitationRedeemable({
  ministryInvitation,
  now,
}: IsInvitationRedeemableInput): boolean {
  return (
    ministryInvitation.status === 'pending' &&
    compareInstants({
      left: ministryInvitation.expiresAt,
      right: fromDate({ date: now }),
    }) > 0
  );
}

function isUnexpired({ expiresAt, now }: IsUnexpiredInput): boolean {
  return (
    compareInstants({
      left: fromDate({ date: expiresAt }),
      right: fromDate({ date: now }),
    }) > 0
  );
}

/**
 * Checkpoint three from spec §7.4. This is intentionally transport-free: #99
 * will authenticate and call it, while this operation owns the sole database
 * transaction that creates grants and consumes the Ministry Invitation.
 *
 * Every grant runs the availability opener for the Ministry Membership it
 * grants, so a join while a Schedule asks opens the check at once (#1423);
 * a join tells nobody, as the joiner is the actor. Every acceptance takes
 * the Church lock first, as an Account deletion does (spec #1545 section 5):
 * otherwise a deletion holding the User row and an acceptance holding the
 * invitation wait for each other. To keep the opener's lock order (#1454),
 * the invited Ministries' Schedule locks are taken right after their Ministry
 * share locks, before any invitation, profile or membership row: Church →
 * Ministry (SHARE, id order) → each Ministry's Schedules (Cycle id order) →
 * Church Invitation → Ministry Invitation → profile → membership.
 */
export class DbRedemptionManager implements IRedemptionManager {
  private readonly churchRepository: ChurchRepository;
  private readonly churchAccessRepository: Pick<
    ChurchAccessRepository,
    'lockChurch'
  >;
  private readonly identityGateway: RedemptionIdentityGateway;
  private readonly invitationRepository: MinistryInvitationRepository;
  private readonly invitationVerificationCodeManager: IInvitationVerificationCodeManager;
  private readonly redemptionRepository: RedemptionRepository;
  private readonly securityLogRepository: SecurityLogRepository;
  private readonly unitOfWork: UnitOfWork;
  private readonly verificationCodeRepository: InvitationVerificationCodeRepository;
  private readonly failureLog: RedemptionFailureLog;
  private readonly membershipChanges: IMinistryMembershipChange[];
  private readonly verificationCodeInspector:
    | VerificationCodeInspector
    | undefined;

  constructor({
    churchRepository,
    churchAccessRepository,
    identityGateway,
    invitationRepository,
    invitationVerificationCodeManager,
    redemptionRepository,
    securityLogRepository,
    unitOfWork,
    verificationCodeRepository,
    failureLog,
    membershipChanges,
    verificationCodeInspector,
  }: DbRedemptionManagerDependencies) {
    this.churchRepository = churchRepository;
    this.churchAccessRepository = churchAccessRepository;
    this.identityGateway = identityGateway;
    this.invitationRepository = invitationRepository;
    this.invitationVerificationCodeManager = invitationVerificationCodeManager;
    this.redemptionRepository = redemptionRepository;
    this.securityLogRepository = securityLogRepository;
    this.unitOfWork = unitOfWork;
    this.verificationCodeRepository = verificationCodeRepository;
    this.failureLog = failureLog;
    this.membershipChanges = membershipChanges;
    this.verificationCodeInspector = verificationCodeInspector;
  }

  async getPublicPreview({
    churchInvitationId,
    now = nowAsDate(),
  }: GetPublicRedemptionPreviewInput): Promise<PublicRedemptionPreview | null> {
    return this.invitationRepository.findPublicRedemptionPreview({
      churchInvitationId,
      now,
    });
  }

  async requestVerificationCode({
    churchInvitationId,
    now = nowAsDate(),
  }: RequestRedemptionCodeInput): Promise<boolean> {
    const preview = await this.getPublicPreview({ churchInvitationId, now });
    if (!preview) return false;
    await this.invitationVerificationCodeManager.issue({
      churchId: preview.churchId,
      churchInvitationId,
      recipientEmail: preview.email,
      churchName: preview.churchName,
      now,
    });
    return true;
  }

  async redeemNewUser({
    churchInvitationId,
    name,
    password,
    code,
    idempotencyKey,
    now = nowAsDate(),
  }: RedeemNewUserInput): Promise<RedeemNewUserOutcome> {
    const preview = await this.getPublicPreview({ churchInvitationId, now });
    if (!preview) {
      const replayed = await this.replayCommitted({
        churchInvitationId,
        password,
        code,
        idempotencyKey,
        now,
      });
      return (
        replayed ?? {
          kind: 'terminal-failure',
          reason: 'INVITATION_UNAVAILABLE',
        }
      );
    }
    try {
      await this.invitationVerificationCodeManager.verify({
        churchInvitationId,
        code,
        idempotencyKey,
        now,
      });
    } catch (error) {
      if (error instanceof VerificationCodeError) {
        return { kind: 'terminal-failure', reason: 'VERIFICATION_FAILED' };
      }
      throw error;
    }
    try {
      return await this.unitOfWork.run(async (tx) => {
        const admitted = await this.admitNewPerson({
          preview,
          name,
          password,
          correlationId: idempotencyKey,
          now,
          tx,
        });
        const { sessionCookie, ...outcome } =
          admitted.kind === 'full-success'
            ? admitted
            : {
                ...(await this.churchOnlyOutcome({
                  sourceChurchId: admitted.sourceChurchId,
                  destinationChurchId: preview.churchId,
                  destinationChurchName: preview.churchName,
                  ministryInvitationId: admitted.ministry.ministryInvitationId,
                  ministryName: admitted.ministry.ministryName,
                })),
                sessionCookie: admitted.sessionCookie,
              };
        const stored: StoredRedemption = { email: preview.email, outcome };
        await this.verificationCodeRepository.recordRedemptionOutcome({
          churchInvitationId,
          redemptionIdempotencyKey: idempotencyKey,
          outcome: stored,
          tx,
        });
        return { ...outcome, sessionCookie };
      });
    } catch (error) {
      if (error instanceof InvitationNotPendingError) {
        // A concurrent request with this key may have just committed it.
        const replayed = await this.replayCommitted({
          churchInvitationId,
          password,
          code,
          idempotencyKey,
          now,
        });
        return (
          replayed ?? {
            kind: 'terminal-failure',
            reason: 'INVITATION_UNAVAILABLE',
          }
        );
      }
      const reason =
        error instanceof MinistryGrantFailure
          ? 'MINISTRY_ACCEPTANCE_FAILED'
          : await this.classifyIdentityFailure({ email: preview.email });
      const cause = error instanceof MinistryGrantFailure ? error.cause : error;
      this.failureLog.record({
        reason,
        churchInvitationId,
        ministryInvitationId:
          preview.ministries[0]?.ministryInvitationId ?? null,
        correlationId: idempotencyKey,
        errorName: cause instanceof Error ? cause.name : typeof cause,
      });
      if (reason === 'EMAIL_ALREADY_REGISTERED')
        return { kind: 'terminal-failure', reason };
      return { kind: 'retryable-failure', reason };
    }
  }

  /**
   * A retry of a redeem that already committed under this key (or the loser
   * of two concurrent same-key requests) gets the original outcome with a
   * fresh session. Needs the code and the account password, so a bare key
   * replays nothing. Null when this key committed nothing.
   */
  private async replayCommitted({
    churchInvitationId,
    password,
    code,
    idempotencyKey,
    now,
  }: ReplayCommittedInput): Promise<RedeemNewUserOutcome | null> {
    const stored = await this.verificationCodeRepository.findRedemptionOutcome({
      churchInvitationId,
      redemptionIdempotencyKey: idempotencyKey,
    });
    if (!stored) return null;
    try {
      await this.invitationVerificationCodeManager.verify({
        churchInvitationId,
        code,
        idempotencyKey,
        now,
      });
    } catch (error) {
      if (error instanceof VerificationCodeError)
        return { kind: 'terminal-failure', reason: 'VERIFICATION_FAILED' };
      throw error;
    }
    const sessionCookie = await this.identityGateway.signIn({
      email: stored.email,
      password,
    });
    if (!sessionCookie)
      return { kind: 'terminal-failure', reason: 'VERIFICATION_FAILED' };
    return { ...stored.outcome, sessionCookie };
  }

  /**
   * One transaction for identity, session, Church admission and any paired
   * Ministry grants: any throw rolls all of them back, and the caller only
   * sees the session cookie after commit. The verification code is consumed
   * before, keyed by the idempotency key, so the same request can be retried.
   */
  private async admitNewPerson({
    preview,
    name,
    password,
    correlationId,
    now,
    tx,
  }: AdmitNewPersonInput): Promise<AdmittedNewPerson> {
    await this.churchAccessRepository.lockChurch({
      churchId: preview.churchId,
      tx,
    });
    // Ministry rows before the Church Invitation: a racing archive's order.
    await this.lockInvitedSchedules({
      churchId: preview.churchId,
      ministryInvitationIds: preview.ministries.map(
        (half) => half.ministryInvitationId,
      ),
      tx,
    });
    await this.ensureChurchInvitationPending({
      churchId: preview.churchId,
      churchInvitationId: preview.churchInvitationId,
      tx,
    });
    const account = await this.identityGateway.createAccount({
      email: preview.email,
      name,
      password,
      tx,
    });
    const { sessionCookie, userId } = account;
    await this.identityGateway.acceptChurchInvitation({
      churchInvitationId: preview.churchInvitationId,
      sessionCookie,
      tx,
    });
    await this.redemptionRepository.recordChurchInvitationAcceptance({
      churchId: preview.churchId,
      churchInvitationId: preview.churchInvitationId,
      userId,
      acceptedAt: now,
      tx,
    });
    await this.identityGateway.setActiveChurch({
      churchId: preview.churchId,
      sessionCookie,
      tx,
    });
    const [headline] = preview.ministries;
    if (!headline)
      return { kind: 'full-success', volunteerId: null, sessionCookie };
    const grant = {
      churchId: preview.churchId,
      userId,
      correlationId,
      tx,
    };
    try {
      // Every pending half joins the one Volunteer profile in this transaction.
      const grants: AcceptedMinistryGrant[] = [];
      for (const half of preview.ministries) {
        await this.ensureChurchMember({
          ...grant,
          ministryInvitationId: half.ministryInvitationId,
          acceptedAt: now,
        });
        grants.push(
          await this.redemptionRepository.acceptPendingMinistryInvitation({
            ...grant,
            ministryInvitationId: half.ministryInvitationId,
            acceptedAt: now,
            auditAction: 'acceptance',
          }),
        );
      }
      await this.openGrantedChecks({
        churchId: preview.churchId,
        userId,
        grants,
        acceptedAt: now,
        tx,
      });
      const volunteerId = grants.at(-1)?.volunteerId ?? null;
      return { kind: 'full-success', volunteerId, sessionCookie };
    } catch (error) {
      if (!(error instanceof CrossChurchVolunteerConflictError))
        throw new MinistryGrantFailure({ cause: error });
      // Refused before any grant write: the Church admission still commits.
      for (const half of preview.ministries) {
        await this.redemptionRepository.recordChurchOnlyPartialAcceptance({
          ...grant,
          ministryInvitationId: half.ministryInvitationId,
          recordedAt: now,
        });
      }
      return {
        kind: 'church-only',
        sourceChurchId: error.sourceChurchId,
        ministry: headline,
        sessionCookie,
      };
    }
  }

  /** After rollback: a committed User with this email (pre-existing or a racing signup) is never touched. */
  /**
   * Row-locks the Church Invitation before Better Auth accepts it: that write
   * is unconditional, so without the lock a revoke committing in between
   * would be overwritten. Same lock order as revoke (Church row, then halves).
   */
  private async ensureChurchInvitationPending({
    churchId,
    churchInvitationId,
    tx,
  }: EnsureChurchInvitationPendingInput): Promise<void> {
    const locked = await this.invitationRepository.lockChurchInvitation({
      churchId,
      churchInvitationId,
      tx,
    });
    if (locked?.status !== 'pending') throw new InvitationNotPendingError();
  }

  /** Tags a Better Auth rejection failure so the decline reports it as identity. */
  private async rejectChurchHalf(
    input: RejectChurchInvitationInput,
  ): Promise<void> {
    try {
      await this.identityGateway.rejectChurchInvitation(input);
    } catch (cause) {
      throw new IdentityRejectFailure({ cause });
    }
  }

  private async classifyIdentityFailure({
    email,
  }: ClassifyIdentityFailureInput): Promise<
    'EMAIL_ALREADY_REGISTERED' | 'IDENTITY_FAILED'
  > {
    const registered = await this.identityGateway
      .isEmailRegistered({ email })
      .catch(() => false);
    return registered ? 'EMAIL_ALREADY_REGISTERED' : 'IDENTITY_FAILED';
  }

  private async churchOnlyOutcome({
    sourceChurchId,
    destinationChurchId,
    destinationChurchName,
    ministryInvitationId,
    ministryName,
  }: ChurchOnlyOutcomeInput): Promise<ChurchOnlyRedemptionOutcome> {
    const sourceChurch = await this.churchRepository.getById({
      id: sourceChurchId,
    });
    return {
      kind: 'church-only',
      sourceChurchName: sourceChurch.name,
      destinationChurchId,
      destinationChurchName,
      ministryInvitationId,
      ministryName,
    };
  }

  async acceptPendingMinistryInvitation({
    churchId,
    ministryInvitationId,
    userId,
    acceptedAt,
    correlationId,
    auditAction = 'acceptance',
  }: AcceptPendingMinistryInvitationInput): Promise<VolunteerId> {
    return this.unitOfWork.run(async (tx) => {
      await this.churchAccessRepository.lockChurch({ churchId, tx });
      await this.lockInvitedSchedules({
        churchId,
        ministryInvitationIds: [ministryInvitationId],
        tx,
      });
      await this.ensureChurchMember({
        churchId,
        userId,
        ministryInvitationId,
        acceptedAt,
        tx,
      });
      const grant =
        await this.redemptionRepository.acceptPendingMinistryInvitation({
          churchId,
          ministryInvitationId,
          userId,
          acceptedAt,
          correlationId: correlationId ?? crypto.randomUUID(),
          auditAction,
          tx,
        });
      await this.openGrantedChecks({
        churchId,
        userId,
        grants: [grant],
        acceptedAt,
        tx,
      });
      return grant.volunteerId;
    });
  }

  /**
   * Shared preamble for every existing-member/lifecycle-branch entry point:
   * resolve the invitation, then the wrong-account check (spec §7.3) — a
   * mismatch is recorded to the security log here, once, so every caller
   * gets it for free rather than re-deriving it.
   */
  private async resolveInvitationContext({
    ministryInvitationId,
    userId,
    now,
    correlationId,
  }: ResolveInvitationContextInput): Promise<ResolvedInvitationContext> {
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
    if (!addressed) {
      const { ministryInvitation } = context;
      // A dead invitation reads the same for every login: nothing to switch to (#1579).
      if (
        ministryInvitation.status !== 'accepted' &&
        !isInvitationRedeemable({ ministryInvitation, now })
      )
        return { status: 'unavailable' };
      await this.securityLogRepository.recordIdentityMismatch({
        churchId: context.ministryInvitation.churchId,
        ministryInvitationId,
        actorId: userId,
        correlationId: correlationId ?? crypto.randomUUID(),
        now,
      });
      return { status: 'identity-mismatch', addressedEmail: context.email };
    }
    if (context.ministryInvitation.status === 'accepted') {
      return { status: 'already-accepted', context };
    }
    return { status: 'redeemable', context };
  }

  async getAuthenticatedInvitationStatus({
    ministryInvitationId,
    userId,
    now = nowAsDate(),
  }: GetAuthenticatedInvitationStatusInput): Promise<AuthenticatedInvitationStatus> {
    const resolved = await this.resolveInvitationContext({
      ministryInvitationId,
      userId,
      now,
    });
    if (resolved.status === 'unavailable') return { kind: 'unavailable' };
    if (resolved.status === 'identity-mismatch') {
      return {
        kind: 'identity-mismatch',
        maskedEmail: maskEmail({ email: resolved.addressedEmail }),
      };
    }
    if (resolved.status === 'already-accepted') {
      const { ministryInvitation, acceptedAt } = resolved.context;
      return {
        kind: 'already-accepted',
        churchId: ministryInvitation.churchId,
        // Rows accepted before accepted_at was recorded fall back to their last update.
        acceptedAt: acceptedAt ?? ministryInvitation.updatedAt,
        churchTimeZone: resolved.context.churchTimeZone,
        inviterName: resolved.context.inviterName,
        ministryName: resolved.context.ministryName,
        ministryAccessLevel: ministryInvitation.ministryAccessLevel,
        roleNames: resolved.context.roleNames,
      };
    }
    const { ministryInvitation } = resolved.context;
    if (!isInvitationRedeemable({ ministryInvitation, now })) {
      return { kind: 'unavailable' };
    }
    const bundle = await this.invitationRepository.findRedemptionBundle({
      ministryInvitation,
      now,
    });
    return {
      churchAccessLevel: bundle.churchAccessLevel,
      ministries: bundle.ministries,
      reviewToken: reviewTokenFor({ bundle }),
      kind: 'redeemable',
      invitationKind: ministryInvitation.kind,
      email: resolved.context.email,
      churchName: resolved.context.churchName,
      ministryName: resolved.context.ministryName,
      ministryAccessLevel: ministryInvitation.ministryAccessLevel,
      roleNames: resolved.context.roleNames,
      expiresAt: toDate({ instant: ministryInvitation.expiresAt }),
    };
  }

  async acceptExistingMember({
    ministryInvitationId,
    userId,
    sessionCookie,
    idempotencyKey,
    reviewToken,
    now = nowAsDate(),
  }: AcceptExistingMemberInput): Promise<AcceptExistingMemberOutcome> {
    const resolved = await this.resolveInvitationContext({
      ministryInvitationId,
      userId,
      now,
      correlationId: idempotencyKey,
    });
    if (resolved.status === 'unavailable')
      return { kind: 'terminal-failure', reason: 'INVITATION_UNAVAILABLE' };
    if (resolved.status === 'identity-mismatch')
      return { kind: 'identity-mismatch' };
    if (resolved.status === 'already-accepted') {
      return {
        kind: 'already-accepted',
        churchId: resolved.context.ministryInvitation.churchId,
      };
    }
    const { ministryInvitation } = resolved.context;
    if (!isInvitationRedeemable({ ministryInvitation, now })) {
      return { kind: 'terminal-failure', reason: 'INVITATION_UNAVAILABLE' };
    }
    try {
      const accepted = await this.unitOfWork.run((tx) =>
        this.acceptReviewedBundle({
          ministryInvitation,
          userId,
          sessionCookie,
          reviewToken,
          acceptedAt: now,
          correlationId: idempotencyKey,
          tx,
        }),
      );
      if (accepted.kind === 'full-success')
        return { ...accepted, churchId: ministryInvitation.churchId };
      return this.churchOnlyOutcome({
        sourceChurchId: accepted.sourceChurchId,
        destinationChurchId: ministryInvitation.churchId,
        destinationChurchName: resolved.context.churchName,
        ministryInvitationId,
        ministryName: resolved.context.ministryName,
      });
    } catch (error) {
      if (error instanceof ReviewedOfferChanged) {
        // A duplicate submit that waited on the first one finds it consumed.
        const latest =
          await this.invitationRepository.findMinistryInvitationContext({
            ministryInvitationId,
          });
        return latest?.ministryInvitation.status === 'accepted'
          ? { kind: 'already-accepted', churchId: ministryInvitation.churchId }
          : { kind: 'offer-changed' };
      }
      if (error instanceof IdentityAcceptFailure)
        return { kind: 'terminal-failure', reason: 'IDENTITY_FAILED' };
      return {
        kind: 'retryable-failure',
        reason: 'MINISTRY_ACCEPTANCE_FAILED',
      };
    }
  }

  /**
   * The review-consistency contract (ADR 0011): under the locks every
   * invitation transition takes, re-read the bundle, refuse it when its
   * review token differs, then grant the Church half and every Ministry half
   * in this one transaction, so a stale review grants nothing.
   */
  private async acceptReviewedBundle({
    ministryInvitation,
    userId,
    sessionCookie,
    reviewToken,
    acceptedAt,
    correlationId,
    tx,
  }: AcceptReviewedBundleInput): Promise<AcceptedBundle> {
    const { churchId, churchInvitationId } = ministryInvitation;
    await this.churchAccessRepository.lockChurch({ churchId, tx });
    const candidates = await this.invitationRepository.findRedemptionBundle({
      ministryInvitation,
      now: acceptedAt,
      tx,
    });
    // After the Church, the lock order shared with mint, revoke and archive:
    // every half's Ministry, then the Church Invitation row, then the halves.
    await this.lockInvitedSchedules({
      churchId,
      ministryInvitationIds: candidates.ministries.map(
        (half) => half.ministryInvitationId,
      ),
      tx,
    });
    if (churchInvitationId) {
      await this.invitationRepository.lockChurchInvitation({
        churchId,
        churchInvitationId,
        tx,
      });
    }
    const bundle = await this.invitationRepository.findRedemptionBundle({
      ministryInvitation,
      now: acceptedAt,
      tx,
    });
    if (reviewTokenFor({ bundle }) !== reviewToken)
      throw new ReviewedOfferChanged();
    if (churchInvitationId && bundle.churchExpiresAt) {
      await this.acceptChurchHalf({
        churchId,
        churchInvitationId: ChurchInvitationId.from(churchInvitationId),
        churchExpiresAt: bundle.churchExpiresAt,
        userId,
        sessionCookie,
        acceptedAt,
        tx,
      });
    }
    const grant = { churchId, userId, acceptedAt, correlationId, tx };
    const grants: AcceptedMinistryGrant[] = [];
    try {
      for (const half of bundle.ministries) {
        await this.ensureChurchMember({
          ...grant,
          ministryInvitationId: half.ministryInvitationId,
        });
        grants.push(
          await this.redemptionRepository.acceptPendingMinistryInvitation({
            ...grant,
            ministryInvitationId: half.ministryInvitationId,
            auditAction: 'ministry_acceptance',
          }),
        );
      }
    } catch (error) {
      if (!(error instanceof CrossChurchVolunteerConflictError)) throw error;
      // Spec §7.5: refused before any grant write; the Church half commits
      // and every Ministry half stays pending for a Volunteer Transfer.
      await this.redemptionRepository.recordChurchOnlyPartialAcceptance({
        churchId,
        ministryInvitationId: ministryInvitation.id,
        userId,
        correlationId,
        recordedAt: acceptedAt,
        tx,
      });
      return { kind: 'church-only', sourceChurchId: error.sourceChurchId };
    }
    await this.openGrantedChecks({ churchId, userId, grants, acceptedAt, tx });
    return {
      kind: 'full-success',
      volunteerId: grants.at(-1)?.volunteerId as VolunteerId,
    };
  }

  /**
   * Joins a signed-in person to the Church, under the Church lock. Better Auth
   * always inserts a `member` row, and a refused insert ends the transaction,
   * so it is not asked for somebody who already is a member (#1906); its
   * checks on the invitation's expiry and addressee are made here instead.
   */
  private async acceptChurchHalf({
    churchId,
    churchInvitationId,
    churchExpiresAt,
    userId,
    sessionCookie,
    acceptedAt,
    tx,
  }: AcceptChurchHalfInput): Promise<void> {
    const isMember = await this.redemptionRepository.isChurchMember({
      churchId,
      userId,
      tx,
    });
    if (isMember) {
      const isAddressed =
        await this.invitationRepository.isChurchInvitationAddressedToUser({
          churchInvitationId,
          userId,
          tx,
        });
      if (
        !isAddressed ||
        !isUnexpired({ expiresAt: churchExpiresAt, now: acceptedAt })
      )
        throw new IdentityAcceptFailure({
          cause: new Error('The Church Invitation expired or is not theirs.'),
        });
    } else {
      try {
        await this.identityGateway.acceptChurchInvitation({
          churchInvitationId,
          sessionCookie,
          tx,
        });
      } catch (cause) {
        throw new IdentityAcceptFailure({ cause });
      }
    }
    await this.redemptionRepository.recordChurchInvitationAcceptance({
      churchId,
      churchInvitationId,
      userId,
      acceptedAt,
      tx,
    });
    await this.identityGateway.setActiveChurch({
      churchId,
      sessionCookie,
      tx,
    });
  }

  /**
   * Share-locks the invited Ministries, then takes each one's Schedule locks
   * through the opener, before any grant write (class comment).
   */
  /**
   * A Ministry is never granted without Church Membership (#1576). A half that
   * is missing, settled or expired is still reported as such first.
   */
  private async ensureChurchMember({
    churchId,
    userId,
    ministryInvitationId,
    acceptedAt,
    tx,
  }: EnsureChurchMemberInput): Promise<void> {
    const isMember = await this.redemptionRepository.isChurchMember({
      churchId,
      userId,
      tx,
    });
    if (isMember) return;
    const half = await this.invitationRepository.findById({
      churchId,
      ministryInvitationId,
      tx,
    });
    const acceptedInstant = fromDate({ date: acceptedAt });
    const live =
      half?.status === 'pending' &&
      compareInstants({ left: half.expiresAt, right: acceptedInstant }) > 0;
    if (!live) throw new PendingMinistryInvitationNotFoundError();
    throw new MinistryGrantWithoutChurchMembershipError();
  }

  private async lockInvitedSchedules({
    churchId,
    ministryInvitationIds,
    tx,
  }: LockInvitedSchedulesInput): Promise<void> {
    const ministryIds = await this.redemptionRepository.lockInvitedMinistries({
      churchId,
      ministryInvitationIds,
      tx,
    });
    for (const ministryId of ministryIds) {
      for (const answer of this.membershipChanges) {
        await answer.lock({ churchId, ministryId, tx });
      }
    }
  }

  /**
   * Opens, or reopens, the checks each granted membership is eligible for in
   * a Schedule still asking. No availability_opened: the joiner is the actor.
   */
  private async openGrantedChecks({
    churchId,
    userId,
    grants,
    acceptedAt,
    tx,
  }: OpenGrantedChecksInput): Promise<void> {
    for (const { ministryId, ministryMembershipId } of grants) {
      // A replayed acceptance granted nothing new.
      if (!ministryMembershipId) continue;
      // Joining needs no guard: it takes nothing from a membership.
      for (const answer of this.membershipChanges) {
        await answer.apply({
          churchId,
          membership: {
            membershipId: ministryMembershipId,
            ministryId,
            subjectUserId: userId,
          },
          change: { kind: 'started' },
          at: fromDate({ date: acceptedAt }),
          tx,
        });
      }
    }
  }

  /**
   * The Church Invitation preamble (ADR 0011 kept rules): a dead invitation
   * is unavailable to every login (#1579), then identity, logged on a
   * mismatch, then the already-accepted retry.
   */
  private async resolveChurchInvitation({
    churchInvitationId,
    userId,
    now,
    correlationId,
  }: ResolveChurchInvitationInput): Promise<ResolvedChurchInvitation> {
    const context = await this.invitationRepository.findChurchInvitationContext(
      { churchInvitationId },
    );
    if (!context) return { status: 'unavailable' };
    const dead =
      context.status !== 'accepted' &&
      (context.status !== 'pending' ||
        !isUnexpired({ expiresAt: context.expiresAt, now }));
    // A dead invitation reads the same for every login: nothing to switch to (#1579).
    if (dead) return { status: 'unavailable' };
    const addressed =
      await this.invitationRepository.isChurchInvitationAddressedToUser({
        churchInvitationId,
        userId,
      });
    if (!addressed) {
      await this.securityLogRepository.recordIdentityMismatch({
        churchId: context.churchId,
        actorId: userId,
        correlationId: correlationId ?? crypto.randomUUID(),
        now,
      });
      return {
        status: 'identity-mismatch',
        maskedEmail: maskEmail({ email: context.email }),
      };
    }
    if (context.status === 'accepted')
      return { status: 'already-accepted', churchId: context.churchId };
    return { status: 'redeemable', context };
  }

  async getChurchInvitationReviewStatus({
    churchInvitationId,
    userId,
    now = nowAsDate(),
  }: GetChurchInvitationReviewStatusInput): Promise<ChurchInvitationReviewStatus> {
    const resolved = await this.resolveChurchInvitation({
      churchInvitationId,
      userId,
      now,
    });
    if (resolved.status === 'unavailable') return { kind: 'unavailable' };
    if (resolved.status === 'identity-mismatch')
      return { kind: 'identity-mismatch', maskedEmail: resolved.maskedEmail };
    if (resolved.status === 'already-accepted')
      return { kind: 'already-accepted', churchId: resolved.churchId };
    const { context } = resolved;
    const bundle = await this.invitationRepository.findRedemptionBundle({
      churchInvitation: { churchId: context.churchId, churchInvitationId },
      now,
    });
    const [oldestHalf] = bundle.ministries;
    if (oldestHalf)
      return {
        kind: 'paired',
        ministryInvitationId: oldestHalf.ministryInvitationId,
      };
    return {
      kind: 'redeemable',
      churchName: context.churchName,
      email: context.email,
      churchAccessLevel: context.churchAccessLevel,
      expiresAt: context.expiresAt,
      inviterName: context.inviterName,
      reviewToken: reviewTokenFor({ bundle }),
    };
  }

  async acceptChurchInvitation({
    churchInvitationId,
    userId,
    sessionCookie,
    idempotencyKey,
    reviewToken,
    now = nowAsDate(),
  }: AcceptChurchInvitationInput): Promise<AcceptChurchInvitationOutcome> {
    const resolved = await this.resolveChurchInvitation({
      churchInvitationId,
      userId,
      now,
      correlationId: idempotencyKey,
    });
    if (resolved.status === 'unavailable')
      return { kind: 'terminal-failure', reason: 'INVITATION_UNAVAILABLE' };
    if (resolved.status === 'identity-mismatch')
      return { kind: 'identity-mismatch', maskedEmail: resolved.maskedEmail };
    if (resolved.status === 'already-accepted')
      return { kind: 'already-accepted', churchId: resolved.churchId };
    const { churchId } = resolved.context;
    let result: ChurchAcceptanceResult;
    try {
      result = await this.unitOfWork.run(async (tx) => {
        await this.churchAccessRepository.lockChurch({ churchId, tx });
        // The Church-only bundle has no halves: after the Church, its row is
        // the only lock. A racing pair row-locks it too, so it serializes.
        const locked = await this.invitationRepository.lockChurchInvitation({
          churchId,
          churchInvitationId,
          tx,
        });
        if (locked?.status === 'accepted') return 'already-accepted';
        if (locked?.status !== 'pending') return 'unavailable';
        const bundle = await this.invitationRepository.findRedemptionBundle({
          churchInvitation: { churchId, churchInvitationId },
          now,
          tx,
        });
        // Expiry can pass between the pre-lock gate and the lock.
        if (
          !bundle.churchExpiresAt ||
          !isUnexpired({ expiresAt: bundle.churchExpiresAt, now })
        )
          return 'unavailable';
        if (reviewTokenFor({ bundle }) !== reviewToken) return 'offer-changed';
        await this.acceptChurchHalf({
          churchId,
          churchInvitationId,
          churchExpiresAt: bundle.churchExpiresAt,
          userId,
          sessionCookie,
          acceptedAt: now,
          tx,
        });
        return 'accepted';
      });
    } catch (error) {
      const cause =
        error instanceof IdentityAcceptFailure ? error.cause : error;
      this.failureLog.record({
        reason: 'IDENTITY_FAILED',
        churchInvitationId,
        ministryInvitationId: null,
        correlationId: idempotencyKey,
        errorName: cause instanceof Error ? cause.name : typeof cause,
      });
      return error instanceof IdentityAcceptFailure
        ? { kind: 'terminal-failure', reason: 'IDENTITY_FAILED' }
        : { kind: 'retryable-failure', reason: 'IDENTITY_FAILED' };
    }
    if (result === 'accepted') return { kind: 'full-success', churchId };
    if (result === 'already-accepted')
      return { kind: 'already-accepted', churchId };
    if (result === 'unavailable')
      return { kind: 'terminal-failure', reason: 'INVITATION_UNAVAILABLE' };
    return { kind: 'offer-changed' };
  }

  async declineInvitation({
    ministryInvitationId,
    userId,
    sessionCookie,
    now = nowAsDate(),
  }: DeclineInvitationInput): Promise<DeclineInvitationOutcome> {
    const resolved = await this.resolveInvitationContext({
      ministryInvitationId,
      userId,
      now,
    });
    if (resolved.status === 'unavailable')
      return { kind: 'terminal-failure', reason: 'INVITATION_UNAVAILABLE' };
    if (resolved.status === 'identity-mismatch')
      return { kind: 'identity-mismatch' };
    if (resolved.status === 'already-accepted') {
      return { kind: 'terminal-failure', reason: 'INVITATION_UNAVAILABLE' };
    }
    const { ministryInvitation } = resolved.context;
    if (ministryInvitation.status === 'rejected') return { kind: 'declined' };
    if (!isInvitationRedeemable({ ministryInvitation, now })) {
      return { kind: 'terminal-failure', reason: 'INVITATION_UNAVAILABLE' };
    }
    const { churchId, churchInvitationId } = ministryInvitation;
    const rejectsChurchHalf =
      ministryInvitation.kind === 'chained' &&
      resolved.context.churchInvitationStatus === 'pending';
    try {
      await this.unitOfWork.run(async (tx) => {
        // The Church first, as an Account deletion locks it before the User
        // row the decline's writes name (spec #1545 section 5).
        await this.churchAccessRepository.lockChurch({ churchId, tx });
        if (rejectsChurchHalf) {
          // Better Auth's reject write is unconditional: lock and recheck
          // the Church row first, so a committed revoke is never overwritten.
          await this.ensureChurchInvitationPending({
            churchId,
            churchInvitationId: churchInvitationId as string,
            tx,
          });
          await this.rejectChurchHalf({
            churchInvitationId: churchInvitationId as string,
            sessionCookie,
            tx,
          });
        }
        await this.redemptionRepository.declineMinistryInvitation({
          churchId,
          ministryInvitationId,
          userId,
          declinedAt: now,
          correlationId: crypto.randomUUID(),
          tx,
        });
      });
    } catch (error) {
      if (error instanceof IdentityRejectFailure)
        return { kind: 'terminal-failure', reason: 'IDENTITY_FAILED' };
      if (
        error instanceof InvitationNotPendingError ||
        error instanceof PendingMinistryInvitationNotFoundError
      )
        return { kind: 'terminal-failure', reason: 'INVITATION_UNAVAILABLE' };
      throw error;
    }
    return { kind: 'declined' };
  }

  async declineChurchInvitation({
    churchInvitationId,
    now = nowAsDate(),
  }: DeclineChurchInvitationInput): Promise<DeclineChurchInvitationOutcome> {
    const result = await this.unitOfWork.run((tx) =>
      this.redemptionRepository.declineChurchInvitation({
        churchInvitationId,
        declinedAt: now,
        tx,
      }),
    );
    if (result === 'unavailable')
      return { kind: 'terminal-failure', reason: 'INVITATION_UNAVAILABLE' };
    return { kind: 'declined' };
  }

  async getDebugVerificationCode({
    churchInvitationId,
    now = nowAsDate(),
  }: GetDebugVerificationCodeInput): Promise<string | null> {
    if (!this.verificationCodeInspector) return null;
    const preview = await this.getPublicPreview({ churchInvitationId, now });
    if (!preview) return null;
    return (
      this.verificationCodeInspector.lastVerificationCodeFor({
        to: preview.email,
      }) ?? null
    );
  }

  async getDebugInvitationLink({
    email,
  }: GetDebugInvitationLinkInput): Promise<string | null> {
    return (
      this.verificationCodeInspector?.lastInvitationLinkFor({ to: email }) ??
      null
    );
  }
}

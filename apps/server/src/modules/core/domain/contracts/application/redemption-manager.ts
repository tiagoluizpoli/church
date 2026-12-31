import type { ChurchAccessLevel } from '../../authority/types';
import type { ChurchId } from '../../branded-ids/church-id';
import type { ChurchInvitationId } from '../../branded-ids/church-invitation-id';
import type { MinistryInvitationId } from '../../branded-ids/ministry-invitation-id';
import type { UserId } from '../../branded-ids/user-id';
import type { VolunteerId } from '../../branded-ids/volunteer-id';
import type { MinistryInvitation } from '../../entities/ministry-invitation';
import type {
  PublicRedemptionMinistry,
  PublicRedemptionPreview,
} from '../../entities/public-redemption-preview';
import type { RedemptionBundleMinistry } from '../../entities/redemption-bundle';
import type { IInvitationVerificationCodeManager } from './invitation-verification-code-manager';
import type { IMinistryMembershipChange } from '@/modules/core/domain/contracts/application/ministry-membership-change';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { ChurchAccessRepository } from '@/modules/core/domain/contracts/infrastructure/church-access.repository';
import type { InvitationVerificationCodeRepository } from '@/modules/core/domain/contracts/infrastructure/invitation-verification-code.repository';
import type {
  ChurchInvitationContext,
  MinistryInvitationContext,
  MinistryInvitationRepository,
} from '@/modules/core/domain/contracts/infrastructure/ministry-invitation.repository';
import type {
  AcceptedMinistryGrant,
  LockInvitedMinistriesInput,
  RedemptionRepository,
} from '@/modules/core/domain/contracts/infrastructure/redemption.repository';
import type { RedemptionFailureLog } from '@/modules/core/domain/contracts/infrastructure/redemption-failure-log';
import type { RedemptionIdentityGateway } from '@/modules/core/domain/contracts/infrastructure/redemption-identity-gateway';
import type { SecurityLogRepository } from '@/modules/core/domain/contracts/infrastructure/security-log.repository';
import type { VerificationCodeInspector } from '@/modules/core/domain/contracts/infrastructure/verification-code-inspector';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

export interface AcceptPendingMinistryInvitationInput {
  churchId: ChurchId;
  ministryInvitationId: MinistryInvitationId;
  userId: UserId;
  acceptedAt: Date;
  correlationId?: string;
  /** Which audit act this grant represents — defaults to 'acceptance' (the new-person chained path). */
  auditAction?: 'acceptance' | 'ministry_acceptance';
}

export type { PublicRedemptionMinistry, PublicRedemptionPreview };

export interface GetPublicRedemptionPreviewInput {
  churchInvitationId: ChurchInvitationId;
  now?: Date;
}

export interface GetDebugVerificationCodeInput {
  churchInvitationId: ChurchInvitationId;
  now?: Date;
}

export interface GetDebugInvitationLinkInput {
  email: string;
}

export interface RequestRedemptionCodeInput {
  churchInvitationId: ChurchInvitationId;
  now?: Date;
}

export interface RedeemNewUserInput {
  churchInvitationId: ChurchInvitationId;
  name: string;
  password: string;
  code: string;
  idempotencyKey: string;
  now?: Date;
}

/** A plain Church Invitation admits a Church Member only: no Volunteer. */
export interface FullRedemptionSuccess {
  kind: 'full-success';
  volunteerId: VolunteerId | null;
  sessionCookie: string;
}

/**
 * Spec §7.5: the redeemer already holds an active Volunteer profile in another
 * Church. Church Membership succeeded; the Ministry half was refused by name.
 * Both Churches are named so the result screen can explain the
 * one-active-Volunteer-profile rule and offer a Volunteer Transfer (§8), which
 * is why the (still `pending`) `ministryInvitationId` is echoed back.
 */
export interface ChurchOnlyRedemptionOutcome {
  kind: 'church-only';
  /** The Church whose active Volunteer profile blocked the Ministry grant. */
  sourceChurchName: string;
  /** The invitation's Church, now the redeemer's Active Church. */
  destinationChurchName: string;
  destinationChurchId: ChurchId;
  ministryInvitationId: MinistryInvitationId;
  /** The invited Ministry the warning names. */
  ministryName: string;
}

export interface RetryableRedemptionFailure {
  kind: 'retryable-failure';
  reason: 'MINISTRY_ACCEPTANCE_FAILED';
}

export interface TerminalRedemptionFailure {
  kind: 'terminal-failure';
  reason: 'VERIFICATION_FAILED' | 'IDENTITY_FAILED';
}

/** The invitation is unknown, expired, revoked or already used. */
export interface InvitationUnavailableFailure {
  kind: 'terminal-failure';
  reason: 'INVITATION_UNAVAILABLE';
}

/** A committed Church-only join: the new session is kept. */
export interface NewPersonChurchOnlyOutcome
  extends ChurchOnlyRedemptionOutcome {
  sessionCookie: string;
}

/** Every new-person write was rolled back; the same invitation can be retried. */
export interface RetryableNewPersonFailure {
  kind: 'retryable-failure';
  reason: 'IDENTITY_FAILED' | 'MINISTRY_ACCEPTANCE_FAILED';
}

export interface TerminalNewPersonFailure {
  kind: 'terminal-failure';
  reason:
    | 'INVITATION_UNAVAILABLE'
    | 'VERIFICATION_FAILED'
    | 'EMAIL_ALREADY_REGISTERED';
}

export type RedeemNewUserOutcome =
  | FullRedemptionSuccess
  | NewPersonChurchOnlyOutcome
  | RetryableNewPersonFailure
  | TerminalNewPersonFailure;

/**
 * Post-authentication lifecycle classification for an existing Church
 * Member's Ministry Invitation (spec §7.3) — pre-authentication, every
 * unavailable state must instead collapse to one indistinguishable response
 * at the transport layer, never reach this far.
 */
export interface GetAuthenticatedInvitationStatusInput {
  ministryInvitationId: MinistryInvitationId;
  userId: UserId;
  now?: Date;
}

export interface RedeemableInvitationStatus {
  kind: 'redeemable';
  /** Distinguishes a chained pair from a Ministry-only invitation so the client can word decline correctly (spec §7.3). */
  invitationKind: 'ministry-only' | 'chained';
  email: string;
  churchName: string;
  ministryName: string;
  ministryAccessLevel: 'volunteer' | 'leader';
  roleNames: string[];
  expiresAt: Date;
  /** Null when the Church Membership already exists: no new Church grant. */
  churchAccessLevel: ChurchAccessLevel | null;
  /** Every Ministry this one acceptance joins, oldest first. */
  ministries: RedemptionBundleMinistry[];
  /** Echoed on accept; see `reviewTokenFor`. */
  reviewToken: string;
}

export interface AlreadyAcceptedInvitationStatus {
  kind: 'already-accepted';
  churchId: ChurchId;
}

/** The recipient's read-only view of what an accepted Ministry Invitation granted. */
export interface AcceptedInvitationReview
  extends AlreadyAcceptedInvitationStatus {
  acceptedAt: Date;
  /** The lens `acceptedAt` is read through. */
  churchTimeZone: string;
  /** Null once the sender deleted their account (spec #1545). */
  inviterName: string | null;
  ministryName: string;
  ministryAccessLevel: 'volunteer' | 'leader';
  roleNames: string[];
}

export interface IdentityMismatchStatus {
  kind: 'identity-mismatch';
}

/** The status read also tells a wrong login who the invitation was addressed to, masked. */
export interface MaskedIdentityMismatchStatus extends IdentityMismatchStatus {
  maskedEmail: string;
}

export interface UnavailableInvitationStatus {
  kind: 'unavailable';
}

export type AuthenticatedInvitationStatus =
  | RedeemableInvitationStatus
  | AcceptedInvitationReview
  | MaskedIdentityMismatchStatus
  | UnavailableInvitationStatus;

export interface AcceptExistingMemberInput {
  ministryInvitationId: MinistryInvitationId;
  userId: UserId;
  /** The caller's own Better Auth session cookie — forwarded as-is, never minted here. */
  sessionCookie: string;
  idempotencyKey: string;
  /** The `reviewToken` of the status the recipient reviewed. */
  reviewToken: string;
  now?: Date;
}

export interface ExistingMemberRedemptionSuccess {
  kind: 'full-success';
  volunteerId: VolunteerId;
  /** The invitation's Church, for the web to land on (#1574). */
  churchId: ChurchId;
}

/** The offer changed since review; nothing was granted. Review it again. */
export interface OfferChangedOutcome {
  kind: 'offer-changed';
}

export type AcceptExistingMemberOutcome =
  | ExistingMemberRedemptionSuccess
  | OfferChangedOutcome
  | ChurchOnlyRedemptionOutcome
  | AlreadyAcceptedInvitationStatus
  | IdentityMismatchStatus
  | RetryableRedemptionFailure
  | InvitationUnavailableFailure
  | TerminalRedemptionFailure;

/** The signed-in review of a plain Church Invitation (ADR 0011, Church-only bundle). */
export interface GetChurchInvitationReviewStatusInput {
  churchInvitationId: ChurchInvitationId;
  userId: UserId;
  now?: Date;
}

export interface RedeemableChurchInvitationStatus {
  kind: 'redeemable';
  churchName: string;
  email: string;
  churchAccessLevel: ChurchAccessLevel;
  expiresAt: Date;
  inviterName: string | null;
  /** Echoed on accept; see `reviewTokenFor`. */
  reviewToken: string;
}

/** The offer has a pending Ministry half: its existing Ministry review is the one review. */
export interface PairedChurchInvitationStatus {
  kind: 'paired';
  /** The oldest pending, unexpired half. */
  ministryInvitationId: MinistryInvitationId;
}

export type ChurchInvitationReviewStatus =
  | RedeemableChurchInvitationStatus
  | PairedChurchInvitationStatus
  | AlreadyAcceptedInvitationStatus
  | MaskedIdentityMismatchStatus
  | UnavailableInvitationStatus;

export interface AcceptChurchInvitationInput {
  churchInvitationId: ChurchInvitationId;
  userId: UserId;
  /** The caller's own Better Auth session cookie — forwarded as-is, never minted here. */
  sessionCookie: string;
  idempotencyKey: string;
  reviewToken: string;
  now?: Date;
}

/** The Church Membership was granted and the invited Church is now active. */
export interface ChurchInvitationAcceptedOutcome {
  kind: 'full-success';
  churchId: ChurchId;
}

/** Every write rolled back; the same review can be submitted again. */
export interface RetryableChurchAcceptanceFailure {
  kind: 'retryable-failure';
  reason: 'IDENTITY_FAILED';
}

export interface TerminalChurchAcceptanceFailure {
  kind: 'terminal-failure';
  reason: 'IDENTITY_FAILED';
}

export type AcceptChurchInvitationOutcome =
  | ChurchInvitationAcceptedOutcome
  | OfferChangedOutcome
  | AlreadyAcceptedInvitationStatus
  | MaskedIdentityMismatchStatus
  | RetryableChurchAcceptanceFailure
  | InvitationUnavailableFailure
  | TerminalChurchAcceptanceFailure;

export interface DeclineInvitationInput {
  ministryInvitationId: MinistryInvitationId;
  userId: UserId;
  sessionCookie: string;
  now?: Date;
}

export interface DeclineChurchInvitationInput {
  churchInvitationId: ChurchInvitationId;
  now?: Date;
}

export type DeclineChurchInvitationOutcome =
  | { kind: 'declined' }
  | { kind: 'terminal-failure'; reason: 'INVITATION_UNAVAILABLE' };

export interface DeclinedOutcome {
  kind: 'declined';
}

export interface DeclineIdentityFailedOutcome {
  kind: 'terminal-failure';
  reason: 'IDENTITY_FAILED';
}

export type DeclineInvitationOutcome =
  | DeclinedOutcome
  | IdentityMismatchStatus
  | InvitationUnavailableFailure
  | DeclineIdentityFailedOutcome;

/** Owns checkpoint three from spec §7.4; no HTTP transport is in #98. */
export interface IRedemptionManager {
  getPublicPreview(
    input: GetPublicRedemptionPreviewInput,
  ): Promise<PublicRedemptionPreview | null>;
  requestVerificationCode(input: RequestRedemptionCodeInput): Promise<boolean>;
  redeemNewUser(input: RedeemNewUserInput): Promise<RedeemNewUserOutcome>;
  acceptPendingMinistryInvitation(
    input: AcceptPendingMinistryInvitationInput,
  ): Promise<VolunteerId>;
  /** Authenticated status check backing #58's existing-member preview (session 2). */
  getAuthenticatedInvitationStatus(
    input: GetAuthenticatedInvitationStatusInput,
  ): Promise<AuthenticatedInvitationStatus>;
  acceptExistingMember(
    input: AcceptExistingMemberInput,
  ): Promise<AcceptExistingMemberOutcome>;
  /** Signed-in status of a Church Invitation; `paired` defers to the Ministry review. */
  getChurchInvitationReviewStatus(
    input: GetChurchInvitationReviewStatusInput,
  ): Promise<ChurchInvitationReviewStatus>;
  /** Accepts the reviewed Church-only bundle and makes its Church active. */
  acceptChurchInvitation(
    input: AcceptChurchInvitationInput,
  ): Promise<AcceptChurchInvitationOutcome>;
  declineInvitation(
    input: DeclineInvitationInput,
  ): Promise<DeclineInvitationOutcome>;
  /** Public: link possession authorizes it; creates no User or session. */
  declineChurchInvitation(
    input: DeclineChurchInvitationInput,
  ): Promise<DeclineChurchInvitationOutcome>;
  /** Non-production support only: null in production, when the invitation
   * is unavailable, or when no code has been captured yet. */
  getDebugVerificationCode(
    input: GetDebugVerificationCodeInput,
  ): Promise<string | null>;
  /** Non-production only: the joining link last emailed to `email`, as captured. */
  getDebugInvitationLink(
    input: GetDebugInvitationLinkInput,
  ): Promise<string | null>;
}

export interface DbRedemptionManagerDependencies {
  churchRepository: ChurchRepository;
  /** The Church lock, taken first by every acceptance (spec #1545 section 5). */
  churchAccessRepository: Pick<ChurchAccessRepository, 'lockChurch'>;
  identityGateway: RedemptionIdentityGateway;
  invitationRepository: MinistryInvitationRepository;
  invitationVerificationCodeManager: IInvitationVerificationCodeManager;
  redemptionRepository: RedemptionRepository;
  securityLogRepository: SecurityLogRepository;
  unitOfWork: UnitOfWork;
  verificationCodeRepository: InvitationVerificationCodeRepository;
  failureLog: RedemptionFailureLog;
  /** Every Module's answer to a membership change, asked in this order. */
  membershipChanges: IMinistryMembershipChange[];
  /** Non-production only — see `getDebugVerificationCode`. */
  verificationCodeInspector?: VerificationCodeInspector;
}

export type LockInvitedSchedulesInput = LockInvitedMinistriesInput;

export interface AcceptChurchHalfInput {
  churchId: ChurchId;
  churchInvitationId: ChurchInvitationId;
  /** Read under the locks, while the invitation was pending. */
  churchExpiresAt: Date;
  userId: UserId;
  sessionCookie: string;
  acceptedAt: Date;
  tx: TransactionContext;
}

export interface EnsureChurchMemberInput {
  churchId: ChurchId;
  userId: UserId;
  /** The half about to be granted: a missing or dead one is reported first. */
  ministryInvitationId: MinistryInvitationId;
  acceptedAt: Date;
  tx: TransactionContext;
}

export interface OpenGrantedChecksInput {
  churchId: ChurchId;
  /** The joiner. */
  userId: UserId;
  grants: AcceptedMinistryGrant[];
  acceptedAt: Date;
  tx: TransactionContext;
}

export interface AdmitNewPersonInput {
  preview: PublicRedemptionPreview;
  name: string;
  password: string;
  correlationId: string;
  now: Date;
  tx: TransactionContext;
}

export interface AdmittedChurchOnly {
  kind: 'church-only';
  sourceChurchId: ChurchId;
  /** The headline half named to the caller; every half stays pending. */
  ministry: PublicRedemptionMinistry;
  sessionCookie: string;
}

export type AdmittedNewPerson = FullRedemptionSuccess | AdmittedChurchOnly;

export interface ReplayCommittedInput {
  churchInvitationId: ChurchInvitationId;
  password: string;
  code: string;
  idempotencyKey: string;
  now: Date;
}

export interface ClassifyIdentityFailureInput {
  email: string;
}

export interface ChurchOnlyOutcomeInput {
  sourceChurchId: ChurchId;
  destinationChurchId: ChurchId;
  destinationChurchName: string;
  ministryInvitationId: AcceptPendingMinistryInvitationInput['ministryInvitationId'];
  ministryName: string;
}

export interface MinistryGrantFailureInput {
  cause: unknown;
}

export interface AcceptReviewedBundleInput {
  ministryInvitation: MinistryInvitation;
  userId: AcceptExistingMemberInput['userId'];
  sessionCookie: string;
  reviewToken: string;
  acceptedAt: Date;
  correlationId: string;
  tx: TransactionContext;
}

export type AcceptedBundle =
  | { kind: 'full-success'; volunteerId: VolunteerId }
  | { kind: 'church-only'; sourceChurchId: ChurchId };

export interface ResolveInvitationContextInput {
  ministryInvitationId: AcceptExistingMemberInput['ministryInvitationId'];
  userId: AcceptExistingMemberInput['userId'];
  now: Date;
  /** The attempt's own correlation id, when the caller has one (e.g. `acceptExistingMember`'s idempotency key). */
  correlationId?: string;
}

export type ResolvedInvitationContext =
  | { status: 'unavailable' }
  | { status: 'identity-mismatch'; addressedEmail: string }
  | { status: 'already-accepted'; context: MinistryInvitationContext }
  | { status: 'redeemable'; context: MinistryInvitationContext };

export interface ResolveChurchInvitationInput {
  churchInvitationId: AcceptChurchInvitationInput['churchInvitationId'];
  userId: AcceptChurchInvitationInput['userId'];
  now: Date;
  correlationId?: string;
}

export type ResolvedChurchInvitation =
  | { status: 'unavailable' }
  | { status: 'identity-mismatch'; maskedEmail: string }
  | { status: 'already-accepted'; churchId: ChurchId }
  | { status: 'redeemable'; context: ChurchInvitationContext };

export type ChurchAcceptanceResult =
  | 'accepted'
  | 'offer-changed'
  | 'already-accepted'
  | 'unavailable';

export interface IsInvitationRedeemableInput {
  ministryInvitation: MinistryInvitation;
  now: Date;
}

export interface IsUnexpiredInput {
  expiresAt: Date;
  now: Date;
}

export interface EnsureChurchInvitationPendingInput {
  churchId: ChurchId;
  churchInvitationId: string;
  tx: TransactionContext;
}

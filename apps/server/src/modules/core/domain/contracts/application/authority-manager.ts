import type { PermissionRules } from '@lunalabs/permissions';
import type {
  AuthorityActor,
  AuthorityDecision,
  DecidePermissionInput,
  PermissionScope,
} from '../../authority/types';
import type { ChurchId } from '../../branded-ids/church-id';
import type { MinistryId } from '../../branded-ids/ministry-id';
import type { UserId } from '../../branded-ids/user-id';
import type { MinistryAccessLevel } from '../../entities/ministry-membership';
import type { ModulesOn } from '../../module-state.types';
import type {
  CorePermissionQuestion,
  InvitationChangeRecord,
  MinistryMemberRecord,
} from '../../permissions/core-access';
import type {
  AskedAccess,
  AskedQuestion,
  MinistryPermission,
  SentCatalog,
} from '../../permissions/permission-question';
import type { AuthorityActorRepository } from '@/modules/core/domain/contracts/infrastructure/authority-actor.repository';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { SchedulingScopeRepository } from '@/modules/core/domain/contracts/infrastructure/scheduling-scope.repository';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

/**
 * Who asks. `actor` is the caller Active Church resolution already read for
 * this request: it is reused instead of read again whenever it names the same
 * User in the same Church and the check passes no `tx`. A check inside a
 * transaction always re-reads, so it sees the facts under its own locks.
 * Nothing keeps the actor beyond the request.
 */
export interface AuthorityCaller {
  churchId: ChurchId;
  userId: UserId;
  actor?: AuthorityActor;
}

export interface DecidePermissionRequest<TQuestion> extends AuthorityCaller {
  question: TQuestion;
  /** What a refusal may reveal; `function` (403) when left out. */
  scope?: PermissionScope;
  /** Reads the actor's authority inside this transaction, after its locks. */
  tx?: TransactionContext;
}

export interface DecidePermissionAnywhereRequest<TPermission>
  extends AuthorityCaller {
  permission: TPermission;
}

export interface DecideMinistryPermissionRequest<TPermission>
  extends AuthorityCaller {
  permission: TPermission;
  ministryId: MinistryId;
}

/** One stored offer: a Ministry Invitation's Ministry and stored level, or neither for a Church offer. */
export type InvitationAuthorityTarget = Omit<
  InvitationChangeRecord,
  'churchId'
>;

export interface CanManageInvitationsInput extends AuthorityCaller {
  invitations: InvitationAuthorityTarget[];
  /** Reads inside the caller's transaction, so it never needs a second connection. */
  tx?: TransactionContext;
}

/**
 * What is done to one Ministry Membership. `changeLevel` makes or unmakes a
 * Ministry leader, so it asks who may give an Access Role.
 */
export type MinistryMembershipOperation =
  | MinistryMemberRecord['operation']
  | 'changeLevel';

/** One stored Ministry Membership and the operation asked of it. */
export interface MinistryMembershipAuthorityTarget {
  ministryId: MinistryId;
  subjectUserId: UserId;
  /** The stored level; for an `add`, the level it is created at. */
  ministryAccessLevel: MinistryAccessLevel;
  operation: MinistryMembershipOperation;
}

export interface DecideManageMinistryMembershipInput extends AuthorityCaller {
  target: MinistryMembershipAuthorityTarget;
  /** Reads the actor's authority inside this transaction, after its locks. */
  tx?: TransactionContext;
}

/** One stored Ministry Membership, asked about every operation at once. */
export type MinistryMembershipHintTarget = Omit<
  MinistryMembershipAuthorityTarget,
  'operation'
>;

/** Whether the caller may perform each operation on one existing membership; an add has no membership yet. */
export type MinistryMembershipHints = Record<
  Exclude<MinistryMembershipOperation, 'add'>,
  boolean
>;

export interface CanManageMinistryMembershipsInput extends AuthorityCaller {
  targets: MinistryMembershipHintTarget[];
}

export interface ListSchedulingChurchIdsInput {
  userId: UserId;
  churchIds: ChurchId[];
}

export interface ResolveCallerCapabilitiesInput extends AuthorityCaller {}

/** One Module that is on: whether it is locked, and whether a Lock waits. */
export interface ModuleLockFact {
  module: string;
  locked: boolean;
  lockWaiting: boolean;
}

/** Navigation data only; protected resources still ask AuthorityService. */
export interface CallerCapabilitiesProjection {
  churchId: ChurchId;
  /**
   * The caller's own Church Member id, for dropping their own Access Role where
   * they can't open their own person page; null without a Church Membership.
   */
  memberId: string | null;
  /**
   * The Church's Modules that are on, by name, so the browser can tell "off"
   * from "not yours". Core and Billing are always on and never listed.
   */
  modulesOn: ModulesOn;
  /**
   * Each Module that is on, whether it is locked (read-only) and whether a Lock
   * waits: Core's facts, nothing about why (spec #1552).
   */
  moduleLocks: ModuleLockFact[];
  /** What the caller may do in this Church, finished, for the browser to ask. */
  rules: PermissionRules;
}

/**
 * Resolves the calling `AuthorityActor`, then asks `AuthorityService` for a
 * decision. `TQuestion` is what its caller may ask about: Core's permissions, or
 * another Module's and Core's.
 */
export interface IAuthorityManager<
  TQuestion extends AskedQuestion = CorePermissionQuestion,
> {
  /** May the caller do this to this very record? */
  decidePermission(
    input: DecidePermissionRequest<TQuestion>,
  ): Promise<AuthorityDecision>;
  /** Could the caller do it to any record at all? The 403 before a 404. */
  decidePermissionAnywhere(
    input: DecidePermissionAnywhereRequest<TQuestion['permission']>,
  ): Promise<AuthorityDecision>;
  /** A permission over one Ministry; a missing Ministry is refused as hidden. */
  decideMinistryPermission(
    input: DecideMinistryPermissionRequest<MinistryPermission<TQuestion>>,
  ): Promise<AuthorityDecision>;
  /**
   * All the caller may do, for a list's filter; it answers no question by itself.
   * A caller whose facts don't fit the Church holds nothing.
   */
  resolveAccess(input: AuthorityCaller): Promise<AskedAccess<TQuestion>>;
  /** Whether the caller may resend or revoke each offer, in input order; one actor read. */
  canManageInvitations(input: CanManageInvitationsInput): Promise<boolean[]>;
  /** The gatekeeper's target-aware Ministry Membership decision for one stored target. */
  decideManageMinistryMembership(
    input: DecideManageMinistryMembershipInput,
  ): Promise<AuthorityDecision>;
  /** Presentation hints from the same rules, one per target in input order; one actor read. */
  canManageMinistryMemberships(
    input: CanManageMinistryMembershipsInput,
  ): Promise<MinistryMembershipHints[]>;
  resolveCallerCapabilities(
    input: ResolveCallerCapabilitiesInput,
  ): Promise<CallerCapabilitiesProjection>;
  /**
   * Which of these Churches give the User scheduling access (ChurchAdmin or a
   * led Ministry), at one read however many Churches are asked about.
   */
  listSchedulingChurchIds(
    input: ListSchedulingChurchIdsInput,
  ): Promise<ChurchId[]>;
}

export interface MinistryMembershipQuestionInput {
  churchId: ChurchId;
  /** Who asks: making yourself leader is asked as such. */
  callerId: UserId;
  target: MinistryMembershipAuthorityTarget;
}

export interface MinistryExistsInput {
  churchId: ChurchId;
  ministryId: MinistryId;
}

export type DecideForActorInput<TQuestion extends AskedQuestion> = Omit<
  DecidePermissionInput<TQuestion>,
  'catalog'
>;

export interface ResolveActorInput extends AuthorityCaller {
  tx?: TransactionContext;
}

export interface DbAuthorityManagerDependencies<
  TQuestion extends AskedQuestion = CorePermissionQuestion,
> {
  /** Every Module's permissions; Core's alone when left out. */
  permissionCatalog?: SentCatalog<TQuestion | CorePermissionQuestion>;
  actorRepository: AuthorityActorRepository;
  scopeRepository: SchedulingScopeRepository;
  ministryRepository: MinistryRepository;
}

import type {
  HeldCondition,
  KeepPermission,
  PermissionDeclaration,
  PermissionRules,
  ToRulesInput,
} from '@lunalabs/permissions';
import type { MinistryId } from '../branded-ids/ministry-id';
import type {
  CallerHeldRole,
  ChurchScoped,
  MinistryReachRecord,
  MinistryScoped,
  OwnedByMember,
  OwnedByVolunteer,
} from './core-access';

/** What the gatekeeper reads of any record, whatever else it holds. */
export interface AskedRecord extends ChurchScoped {
  ministryId?: MinistryId | null;
}

/**
 * Any Module's question. The gatekeeper's types take the questions their caller
 * may ask: Core names only its own, and each Module brings the ones it declares.
 */
export interface AskedQuestion {
  permission: string;
  record: AskedRecord;
}

/** Each permission of a Module with the record it is asked about. */
export type PermissionQuestion<TRecords> = {
  [TPermission in keyof TRecords]: {
    permission: TPermission;
    record: TRecords[TPermission];
  };
}[keyof TRecords];

/** The permissions whose record is `TRecord`, told by the field it must have. */
type PermissionAbout<TQuestion, TRecord, TField> = TQuestion extends {
  permission: infer TPermission;
  record: infer TAsked;
}
  ? TRecord extends TAsked
    ? TField extends keyof TAsked
      ? TPermission
      : never
    : never
  : never;

/** The permissions asked about a Ministry, or something in it. */
export type MinistryPermission<TQuestion> = PermissionAbout<
  TQuestion,
  MinistryScoped,
  'ministryId'
>;

/**
 * The permissions a list is read by: a null Ministry asks about the whole
 * Church, so a Ministry leader holds them only Ministry by Ministry.
 */
export type ReachPermission<TQuestion> = PermissionAbout<
  TQuestion,
  MinistryReachRecord,
  'ministryId'
>;

/** The permissions asked about the caller's own Volunteer profile. */
export type VolunteerPermission<TQuestion> = PermissionAbout<
  TQuestion,
  OwnedByVolunteer,
  'volunteerId'
>;

/** The permissions asked about the Church, or about the caller's own records. */
export type CallerPermission<TQuestion> = PermissionAbout<
  TQuestion,
  OwnedByMember,
  'churchId'
>;

/**
 * One Ministry, null (the whole Church) only where a list is read by it, or one
 * Volunteer.
 */
export type RecordQuestionInput<TQuestion> =
  | { permission: MinistryPermission<TQuestion>; record: MinistryScoped }
  | { permission: ReachPermission<TQuestion>; record: MinistryReachRecord }
  | { permission: VolunteerPermission<TQuestion>; record: OwnedByVolunteer };

export interface AccessForCallerInput {
  heldRoles: readonly CallerHeldRole[];
  /**
   * Leaves out the permissions of a Module that is off, and the `change` ones
   * of a Module that is locked; `AuthorityService` always says.
   */
  keep?: KeepPermission;
}

export interface AskAnywhereInput<TPermission> {
  permission: TPermission;
}

/** What one caller may do (`PermissionAccess`), for the questions asked here. */
export interface AskedAccess<TQuestion extends AskedQuestion> {
  can(question: TQuestion): boolean;
  /** Where it is held, for `permissionFilter` to write a list's query from. */
  conditionsFor(
    input: AskAnywhereInput<TQuestion['permission']>,
  ): readonly HeldCondition[];
  requireAnywhere(input: AskAnywhereInput<TQuestion['permission']>): void;
}

/**
 * Whose rows a list shows: what the caller may do, and the permission the list is
 * read by. `permissionFilter` turns it into the query's filter; only the
 * gatekeeper gives the access.
 */
export interface ListAccess<
  TQuestion extends AskedQuestion = AskedQuestion,
  TPermission extends ReachPermission<TQuestion> = ReachPermission<TQuestion>,
> {
  access: AskedAccess<TQuestion>;
  permission: TPermission;
}

/** What the gatekeeper asks: Core's own catalog, or that of every Module. */
export interface AskedCatalog<TQuestion extends AskedQuestion> {
  /** Every permission it knows, by name: the gate reads each one's kind. */
  readonly permissions: ReadonlyMap<string, PermissionDeclaration>;
  accessFor(input: AccessForCallerInput): AskedAccess<TQuestion>;
}

/** The same access, which can also be sent to the browser as finished rules. */
export interface SentAccess<TQuestion extends AskedQuestion>
  extends AskedAccess<TQuestion> {
  toRules(input: ToRulesInput): PermissionRules;
}

/** The catalog of every Module, as the authority manager holds it. */
export interface SentCatalog<TQuestion extends AskedQuestion> {
  /** Every permission it knows, by name: the gate reads each one's kind. */
  readonly permissions: ReadonlyMap<string, PermissionDeclaration>;
  accessFor(input: AccessForCallerInput): SentAccess<TQuestion>;
}

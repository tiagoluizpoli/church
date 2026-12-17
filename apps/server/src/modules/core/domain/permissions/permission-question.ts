import type { PermissionAccess } from '@lunalabs/permissions';
import type { MinistryId } from '../branded-ids/ministry-id';
import type {
  ChurchScoped,
  CoreHeldRole,
  CorePermissionRecords,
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
 * Core's records and those of any other Module: Core's code names its own
 * permissions only, and leaves the rest to the Module that declares them.
 */
export type KnownRecords<TRecords> = CorePermissionRecords & {
  [TPermission in keyof TRecords]: AskedRecord;
};

/** A permission with the record it is asked about. */
export type PermissionQuestion<TRecords> = {
  [TPermission in keyof TRecords]: {
    permission: TPermission;
    record: TRecords[TPermission];
  };
}[keyof TRecords];

/** The permissions asked about a Ministry, or something in it. */
export type MinistryPermission<TRecords> = {
  [TPermission in keyof TRecords]: MinistryScoped extends TRecords[TPermission]
    ? 'ministryId' extends keyof TRecords[TPermission]
      ? TPermission
      : never
    : never;
}[keyof TRecords];

/**
 * The permissions a list is read by: a null Ministry asks about the whole
 * Church, so a Ministry leader holds them only Ministry by Ministry.
 */
export type ReachPermission<TRecords> = {
  [TPermission in keyof TRecords]: MinistryReachRecord extends TRecords[TPermission]
    ? 'ministryId' extends keyof TRecords[TPermission]
      ? TPermission
      : never
    : never;
}[keyof TRecords];

/** One Ministry; null, for the whole Church, only where a list is read by it. */
export type MinistryQuestionInput<TRecords> =
  | { permission: MinistryPermission<TRecords>; record: MinistryScoped }
  | { permission: ReachPermission<TRecords>; record: MinistryReachRecord };

/** The permissions asked about the Church, or about the caller's own records. */
export type CallerPermission<TRecords> = {
  [TPermission in keyof TRecords]: OwnedByMember extends TRecords[TPermission]
    ? TPermission
    : never;
}[keyof TRecords];

/** The permissions asked about a record of the caller's own Volunteer profile. */
export type VolunteerPermission<TRecords> = {
  [TPermission in keyof TRecords]: OwnedByVolunteer extends TRecords[TPermission]
    ? 'volunteerId' extends keyof TRecords[TPermission]
      ? TPermission
      : never
    : never;
}[keyof TRecords];

export interface AccessForCallerInput {
  heldRoles: readonly CoreHeldRole[];
}

/** What the gatekeeper asks: Core's own catalog, or that of every Module. */
export interface AskedCatalog<TRecords> {
  accessFor(input: AccessForCallerInput): PermissionAccess<TRecords>;
}

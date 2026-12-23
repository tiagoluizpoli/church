import type { Instant } from '@lunalabs/time';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface SchedulingDeletionPersonInput {
  userId: UserId;
  churchIds: ChurchId[];
  /** Absent: read outside a transaction, as the screen does. */
  tx?: TransactionContext;
}

export interface EraseSchedulingLinksInput {
  userId: UserId;
  /** Kept in the Assignment audit for a year. */
  name: string;
  /** When the account is deleted: entries a year older get no name. */
  at: Instant;
  tx: TransactionContext;
}

export interface SchedulingChurchInput {
  churchId: ChurchId;
  tx: TransactionContext;
}

export interface DeletedPersonVolunteer {
  churchId: ChurchId;
  volunteerId: VolunteerId;
}

export interface DeletedPersonMinistry {
  churchId: ChurchId;
  ministryId: MinistryId;
}

/** Scheduling's reads and writes for an Account deletion (spec #1545, section 2). */
export interface SchedulingAccountDeletionRepository {
  /** Their Volunteer profiles in these Churches, retired ones too, by Church then id. */
  listVolunteers(
    input: SchedulingDeletionPersonInput,
  ): Promise<DeletedPersonVolunteer[]>;
  /** The Ministries they have a Ministry Membership in, archived ones too, by Church then id. */
  listMinistries(
    input: SchedulingDeletionPersonInput,
  ): Promise<DeletedPersonMinistry[]>;
  /**
   * Clears what still points at them once their future Assignments are
   * withdrawn: the Volunteer on every Assignment, the audit's actor (keeping
   * the name), their Volunteer IDs in applied proposals, and the undo data
   * that would put them back or names them. The rest goes with the User row.
   */
  eraseLinks(input: EraseSchedulingLinksInput): Promise<void>;
  /**
   * W8: every Assignment of a Church deleted whole. An Assignment refuses the
   * deletion of its Volunteer (RESTRICT), and both cascade from the Church.
   * Postgres fires a row's foreign-key triggers by name, which carries each
   * constraint's OID as text: the test database's order takes Assignments
   * first, but a database restored or migrated otherwise need not. So they
   * go first here.
   */
  deleteChurchAssignments(input: SchedulingChurchInput): Promise<void>;
}

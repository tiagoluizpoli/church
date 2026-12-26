import type { CalendarDay } from '@lunalabs/time';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface ScheduleExportScopeInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  cycleId: CycleId;
  tx?: TransactionContext;
}

/** The rows of the Events whose Church-local start day is in `from`..`to`. */
export interface ScheduleExportRowsInput extends ScheduleExportScopeInput {
  from: CalendarDay;
  to: CalendarDay;
  timeZone: string;
}

/** The Schedule a Ministry has in a Cycle, with what its export header shows. */
export interface ScheduleExportFacts {
  ministryName: string;
  cycleName: string;
  cycleStartDate: CalendarDay;
  cycleEndDate: CalendarDay;
  timeZone: string;
  logoKey: string | null;
  /** `#rrggbb`, or null for the app's own primary. */
  accentColor: string | null;
  /** Some Participation of the Schedule was published. */
  published: boolean;
  /** Latest change of its Events and Participations. */
  changedAt: Date;
}

/**
 * One served, shown EventTimeBlock joined down to one Assignment. Columns
 * from a missing Shift, ShiftRequirement or Assignment are null.
 */
export interface ScheduleExportRow {
  eventId: string;
  eventTitle: string;
  eventStart: Date;
  eventEnd: Date;
  eventCancelled: boolean;
  /** Null for a one-off Event or one whose EventTemplate was deleted. */
  eventTemplateId: string | null;
  blockId: string;
  blockLabel: string | null;
  blockCancelled: boolean;
  shiftId: string | null;
  shiftLabel: string | null;
  shiftStart: Date | null;
  shiftEnd: Date | null;
  requirementId: string | null;
  sectorId: string | null;
  sectorName: string | null;
  roleId: string | null;
  roleName: string | null;
  peopleNeeded: number | null;
  assignmentId: string | null;
  /**
   * Null with an Assignment present: the Person who held it deleted their
   * account (spec #1545), so the place is still filled.
   */
  volunteerId: string | null;
  volunteerName: string | null;
}

/** The read-only export read of one Ministry's Schedule in one Cycle (#1243). */
export interface ScheduleExportRepository {
  /** Null when the Ministry has no Schedule in the Cycle. */
  findSchedule(
    input: ScheduleExportScopeInput,
  ): Promise<ScheduleExportFacts | null>;
  /**
   * In a total order: Event start, block start, Shift start, then Sector,
   * Role and Volunteer name ignoring case, ids breaking ties.
   */
  listRows(input: ScheduleExportRowsInput): Promise<ScheduleExportRow[]>;
  /** Every Sector of the Ministry, alphabetical ignoring case. */
  listSectorIds(input: ScheduleExportScopeInput): Promise<string[]>;
  /** Every Role of the Ministry, alphabetical ignoring case. */
  listRoleIds(input: ScheduleExportScopeInput): Promise<string[]>;
}

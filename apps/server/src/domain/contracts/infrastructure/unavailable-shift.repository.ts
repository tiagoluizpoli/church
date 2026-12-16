import type {
  AvailabilityCheckId,
  ChurchId,
  EventId,
  EventTimeBlockId,
  MinistryParticipationId,
  ShiftId,
  VolunteerId,
} from '../../branded-ids';
import type { UnavailableShift } from '../../entities/unavailable-shift';
import type { TransactionContext } from './transaction-context';

export interface ListUnavailableShiftsByCheckInput {
  churchId: ChurchId;
  availabilityCheckId: AvailabilityCheckId;
  tx?: TransactionContext;
}

export interface ListUnavailableShiftsByChecksInput {
  churchId: ChurchId;
  availabilityCheckIds: AvailabilityCheckId[];
  tx?: TransactionContext;
}

export interface ListUnavailableShiftsByParticipationInput {
  churchId: ChurchId;
  participationId: MinistryParticipationId;
  tx?: TransactionContext;
}

export interface ListUnavailableShiftsByParticipationsInput {
  churchId: ChurchId;
  participationIds: MinistryParticipationId[];
  tx?: TransactionContext;
}

export interface ReplaceUnavailableShiftsForCheckInput {
  churchId: ChurchId;
  availabilityCheckId: AvailabilityCheckId;
  shiftIds: ShiftId[];
  tx?: TransactionContext;
}

export interface ListUnavailableShiftsByVolunteerForEventInput {
  churchId: ChurchId;
  volunteerId: VolunteerId;
  eventId: EventId;
  tx?: TransactionContext;
}

export interface ListUnavailableShiftsByVolunteersInput {
  churchId: ChurchId;
  volunteerIds: VolunteerId[];
  tx?: TransactionContext;
}

export interface DeleteScopeUnavailableShiftsInput {
  churchId: ChurchId;
  /** The cancelled blocks: every mark on one of their Shifts goes. */
  eventTimeBlockIds: EventTimeBlockId[];
  tx: TransactionContext;
}

/** Unavailable shifts: existence of a row = volunteer unavailable for that shift. */
export interface UnavailableShiftRepository {
  listByVolunteerForEvent(
    input: ListUnavailableShiftsByVolunteerForEventInput,
  ): Promise<UnavailableShift[]>;

  /** Bulk-fetch unavailable shifts for a set of volunteers. */
  listByVolunteers(
    input: ListUnavailableShiftsByVolunteersInput,
  ): Promise<UnavailableShift[]>;

  /** The actionable marks on every Shift of the Participation. */
  listByParticipation(
    input: ListUnavailableShiftsByParticipationInput,
  ): Promise<UnavailableShift[]>;

  /** Every listed participation's marks in one read, in `listByParticipation`'s order. */
  listByParticipations(
    input: ListUnavailableShiftsByParticipationsInput,
  ): Promise<UnavailableShift[]>;

  listUnavailableShiftsByCheck(
    input: ListUnavailableShiftsByCheckInput,
  ): Promise<UnavailableShift[]>;

  listUnavailableShiftsByChecks(
    input: ListUnavailableShiftsByChecksInput,
  ): Promise<UnavailableShift[]>;

  /** Replaces the check's full set of unavailable shifts (PUT semantics). */
  replaceUnavailableShiftsForCheck(
    input: ReplaceUnavailableShiftsForCheckInput,
  ): Promise<void>;
  /** Deletes the UnavailableShifts on the blocks' Shifts; returns how many. */
  deleteScopeUnavailableShifts(
    input: DeleteScopeUnavailableShiftsInput,
  ): Promise<number>;
}

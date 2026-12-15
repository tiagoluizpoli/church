import type {
  ChurchId,
  MinistryId,
  MinistryParticipationId,
  ShiftId,
} from '../../branded-ids';

export interface ResolveParticipationMinistryInput {
  churchId: ChurchId;
  participationId: MinistryParticipationId;
}

export interface ResolveShiftMinistryInput {
  churchId: ChurchId;
  shiftId: ShiftId;
}

/**
 * Reads the Ministry that owns a Scheduling object identified only by its id,
 * in the Church asked about; null when there is none or the id is invalid.
 */
export interface SchedulingMinistryRepository {
  resolveParticipationMinistry(
    input: ResolveParticipationMinistryInput,
  ): Promise<MinistryId | null>;
  resolveShiftMinistry(
    input: ResolveShiftMinistryInput,
  ): Promise<MinistryId | null>;
}

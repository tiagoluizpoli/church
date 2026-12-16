import type { ChurchId } from '../../branded-ids/church-id';
import type { MinistryId } from '../../branded-ids/ministry-id';
import type { MinistryParticipationId } from '../../branded-ids/ministry-participation-id';
import type { ShiftId } from '../../branded-ids/shift-id';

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

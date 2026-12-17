import type { MinistryParticipationId } from '../../domain/branded-ids/ministry-participation-id';
import type { ShiftId } from '../../domain/branded-ids/shift-id';
import type { ISchedulingAuthority } from '../../domain/contracts/application/scheduling-authority';
import type { AuthorityAccessInput } from '@/modules/core/api/auth/authority-access.types';

/** Who asks, and the Scheduling decisions about their Shifts and Participations. */
export interface SchedulingAccessInput extends AuthorityAccessInput {
  schedulingAuthority: ISchedulingAuthority;
}

export interface AssertShiftScopeInput extends SchedulingAccessInput {
  shiftId: ShiftId;
}

export interface AssertParticipationScopeInput extends SchedulingAccessInput {
  participationId: MinistryParticipationId;
}

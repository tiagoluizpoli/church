import type {
  MinistryParticipationId,
  ShiftId,
} from '../../domain/branded-ids';
import type { ISchedulingAuthority } from '../../domain/contracts/application/scheduling-authority';
import type { AuthorityAccessInput } from './authority-access.types';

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

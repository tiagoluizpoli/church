import type { CalendarDay } from '@lunalabs/time';
import type { ParticipationState } from '../../entities/ministry-participation';
import type { Cycle, CycleState } from '@/modules/core/domain/entities/cycle';

/** Why a Schedule is not asking for availability: the state a refused transition names as `from`. */
export type ScheduleAskRefusal =
  | 'past'
  | CycleState
  | 'published'
  | 'not_asked';

export interface CycleAskRefusalInput {
  cycle: Cycle;
  /** Today in the Church Timezone. */
  churchToday: CalendarDay;
}

export interface ScheduleAskingRefusalInput extends CycleAskRefusalInput {
  /** States of the Schedule's MinistryParticipations that serve a block. */
  servingStates: ParticipationState[];
  /** Whether the Schedule has an ask record. */
  asked: boolean;
}

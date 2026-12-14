import type { CalendarDay } from '@lunalabs/time';
import type { GetCycleAvailabilityStatus200 } from '@/infrastructure/api/churchAPI.schemas';

export interface AnswersProgressInput {
  answers: Pick<
    GetCycleAvailabilityStatus200,
    'asked' | 'confirmed' | 'answerBy'
  >;
  /** Today in the Church Timezone. */
  churchDay: CalendarDay;
}

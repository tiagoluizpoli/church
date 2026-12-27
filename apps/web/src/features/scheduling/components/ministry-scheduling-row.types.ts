import type { GetMinistryScheduling200StoppingAfter } from '@/infrastructure/api/churchAPI.schemas';

export interface StopEndInput {
  after: NonNullable<GetMinistryScheduling200StoppingAfter>;
  timeZone: string;
}

/** As the texts name it. */
export interface StopEnd {
  date: string;
  cycles: string;
}

import type { GetCycleParticipation200EventsItem } from '@/infrastructure/api/churchAPI.schemas';

type ParticipationBlock =
  GetCycleParticipation200EventsItem['eventTimeBlocks'][number];

export interface ServedSummaryInput {
  events: {
    eventTimeBlocks: (Pick<ParticipationBlock, 'included' | 'cancelled'> & {
      eventTimeBlock: Pick<ParticipationBlock['eventTimeBlock'], 'startTime'>;
      shifts: unknown[];
    })[];
  }[];
  timeZone: string;
}

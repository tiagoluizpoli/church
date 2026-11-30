import { now, today } from '@church/time';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { prepareParticipationQuery } from '../components/prepare/prepare-participation-query';
import { useSchedule } from './use-schedule';
import type {
  BlockAvailability,
  UseBlockAvailabilityInput,
} from '@/features/scheduling/hooks/use-block-availability.types';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { adminApi } from '@/utils/api-instances';

/**
 * The Schedule page's per-block coverage, for the board: who answered available
 * for each block. Undefined before availability is asked, and while it loads,
 * so the board then says only who is placed.
 */
export function useBlockAvailability({
  ministryId,
  cycleId,
}: UseBlockAvailabilityInput): BlockAvailability | undefined {
  const { churchTimezone } = useTimezone();
  const schedule = useSchedule({ ministryId, cycleId }).data;
  const asked =
    schedule !== undefined &&
    schedule.stage !== 'to_prepare' &&
    schedule.stage !== 'not_serving';
  // The Schedule page's unfiltered read and answers read: one cache entry each.
  const participation = useQuery({
    ...prepareParticipationQuery({ ministryId, cycleId, search: {} }),
    enabled: asked,
  });
  const answers = useQuery({
    queryKey: ['availability-status', cycleId, ministryId],
    enabled: asked,
    queryFn: () =>
      adminApi.getCycleAvailabilityStatus(cycleId, { ministryId, limit: 1 }),
  });
  const availableByBlock = useMemo(
    () =>
      new Map(
        participation.data?.events.flatMap((event) =>
          event.eventTimeBlocks.map((block): [string, number] => [
            block.eventTimeBlock.id,
            block.answerCoverage.available,
          ]),
        ),
      ),
    [participation.data],
  );
  if (!asked || !schedule || !participation.data || !answers.data)
    return undefined;
  const churchDay = today({ instant: now(), timeZone: churchTimezone });
  const { answerBy } = answers.data;
  return {
    availableByBlock,
    pending: answers.data.asked - answers.data.confirmed,
    answersClosed:
      schedule.stage === 'assigning' ||
      schedule.stage === 'published' ||
      Boolean(answerBy && answerBy < churchDay),
    past: schedule.cycle.state === 'past',
  };
}

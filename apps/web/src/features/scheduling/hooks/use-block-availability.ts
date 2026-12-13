import { now, today } from '@lunalabs/time';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { availabilityStatusQuery } from '@/features/scheduling/components/availability-status-query';
import { prepareParticipationQuery } from '@/features/scheduling/components/prepare/prepare-participation-query';
import type {
  BlockAvailability,
  UseBlockAvailabilityInput,
} from '@/features/scheduling/hooks/use-block-availability.types';
import { answersProgress } from '@/features/scheduling/utils/answers-progress';
import { useTimezone } from '@/shared/hooks/use-timezone';

/**
 * The Schedule page's per-block coverage, for the board: who answered available
 * for each block. Undefined before availability is asked, and while it loads,
 * so the board then says only who is placed.
 */
export function useBlockAvailability({
  ministryId,
  cycleId,
  asked,
  answersOpen,
  past,
}: UseBlockAvailabilityInput): BlockAvailability | undefined {
  const { churchTimezone } = useTimezone();
  // The Schedule page's unfiltered read and the answers read: one cache entry each.
  const participation = useQuery({
    ...prepareParticipationQuery({ ministryId, cycleId, search: {} }),
    enabled: asked,
  });
  const answers = useQuery({
    ...availabilityStatusQuery({ cycleId, ministryId }),
    enabled: asked,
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
  if (!asked || !participation.data || !answers.data) return undefined;
  const { pending, deadlinePassed } = answersProgress({
    answers: answers.data,
    churchDay: today({ instant: now(), timeZone: churchTimezone }),
  });
  return {
    availableByBlock,
    pending,
    answersClosed: !answersOpen || deadlinePassed,
    past,
  };
}

import { describe, expect, it } from 'vitest';
import { servedSummary } from '@/features/scheduling/utils/served-summary';

const block = (
  startTime: string,
  included: boolean,
  shifts = 1,
  cancelled = false,
) => ({
  eventTimeBlock: { startTime },
  included,
  cancelled,
  shifts: Array.from({ length: shifts }, () => ({})),
});

describe('servedSummary', () => {
  it('counts the days, blocks and Shifts the Ministry serves, out of the blocks it could', () => {
    expect(
      servedSummary({
        events: [
          {
            eventTimeBlocks: [
              block('2027-01-03T12:00:00Z', true, 2),
              block('2027-01-03T15:00:00Z', true),
            ],
          },
          // 01:30 UTC on the 7th is still the 6th in São Paulo.
          { eventTimeBlocks: [block('2027-01-07T01:30:00Z', true, 1)] },
          { eventTimeBlocks: [block('2027-01-10T12:00:00Z', false)] },
        ],
        timeZone: 'America/Sao_Paulo',
      }),
    ).toEqual({ days: 2, servedBlocks: 3, blocks: 4, shifts: 4 });
  });

  it('leaves cancelled blocks out of every count', () => {
    expect(
      servedSummary({
        events: [
          { eventTimeBlocks: [block('2027-01-03T12:00:00Z', true, 2, true)] },
        ],
        timeZone: 'America/Sao_Paulo',
      }),
    ).toEqual({ days: 0, servedBlocks: 0, blocks: 0, shifts: 0 });
  });
});

import { parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { cycleToday } from '@/current-cycle';

const OCTOBER = { startDate: '2026-10-01', endDate: '2026-10-31' };
const SAO_PAULO = 'America/Sao_Paulo';

function at(value: string) {
  return parseInstant({ value });
}

describe('cycleToday', () => {
  it("gives the Church's today while it falls inside the Cycle, its first and last days included", () => {
    expect(
      cycleToday({
        cycle: OCTOBER,
        instant: at('2026-10-15T12:00:00Z'),
        timeZone: SAO_PAULO,
      }),
    ).toBe('2026-10-15');
    expect(
      cycleToday({
        cycle: OCTOBER,
        instant: at('2026-10-01T03:00:00Z'),
        timeZone: SAO_PAULO,
      }),
    ).toBe('2026-10-01');
    expect(
      cycleToday({
        cycle: OCTOBER,
        instant: at('2026-11-01T02:59:59Z'),
        timeZone: SAO_PAULO,
      }),
    ).toBe('2026-10-31');
  });

  it('gives none before or after the Cycle, by the Church timezone and not UTC', () => {
    // 1 November in UTC, still 31 October in São Paulo, and the reverse.
    expect(
      cycleToday({
        cycle: OCTOBER,
        instant: at('2026-10-01T02:59:59Z'),
        timeZone: SAO_PAULO,
      }),
    ).toBeNull();
    expect(
      cycleToday({
        cycle: OCTOBER,
        instant: at('2026-11-01T03:00:00Z'),
        timeZone: SAO_PAULO,
      }),
    ).toBeNull();
  });
});

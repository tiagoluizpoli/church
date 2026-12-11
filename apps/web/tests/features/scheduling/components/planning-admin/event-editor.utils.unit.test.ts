import { parseInstant, resetClock, setTestClock } from '@church/time';
import { afterEach, describe, expect, it } from 'vitest';
import { createEventForm } from '@/features/scheduling/components/planning-admin/event-editor.utils';

const TIME_ZONE = 'America/Sao_Paulo';
const cycle = { startDate: '2026-10-12', endDate: '2026-10-25' };

/** São Paulo is UTC-3: a local noon is 15:00Z. */
function setLocalNoon(day: string) {
  setTestClock({ instant: parseInstant({ value: `${day}T15:00:00.000Z` }) });
}

describe('createEventForm', () => {
  afterEach(() => resetClock());

  it('starts on the Cycle’s first day before the Cycle starts', () => {
    setLocalNoon('2026-10-05');

    expect(createEventForm({ cycle, timeZone: TIME_ZONE }).start).toBe(
      '2026-10-12T22:00:00.000Z',
    );
  });

  it('starts tomorrow once the Cycle has started', () => {
    setLocalNoon('2026-10-14');

    expect(createEventForm({ cycle, timeZone: TIME_ZONE })).toMatchObject({
      start: '2026-10-15T22:00:00.000Z',
      end: '2026-10-16T00:00:00.000Z',
    });
  });

  it('starts on the last day when tomorrow is past it', () => {
    setLocalNoon('2026-10-25');

    expect(createEventForm({ cycle, timeZone: TIME_ZONE }).start).toBe(
      '2026-10-25T22:00:00.000Z',
    );
  });
});

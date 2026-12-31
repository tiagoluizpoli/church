import { describe, expect, it } from 'vitest';
import { EventId } from '@/modules/core/domain/branded-ids/event-id';
import { TeamId } from '@/modules/core/domain/branded-ids/team-id';
import { UnavailableShiftId } from '@/modules/scheduling/domain/branded-ids/unavailable-shift-id';
import { UsualSetupId } from '@/modules/scheduling/domain/branded-ids/usual-setup-id';

describe('Branded ID factories', () => {
  it.each([
    ['EventId', EventId],
    ['UnavailableShiftId', UnavailableShiftId],
    ['UsualSetupId', UsualSetupId],
    ['TeamId', TeamId],
  ])('%s.from() returns the raw string branded as the id type', (_name, brand) => {
    const raw = 'e2e11111-1111-1111-a111-111111111111';
    expect(brand.from(raw)).toBe(raw);
  });
});

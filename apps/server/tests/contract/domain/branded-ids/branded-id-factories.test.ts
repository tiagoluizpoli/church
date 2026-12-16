import { describe, expect, it } from 'vitest';
import { EventId } from '@/domain/branded-ids/event-id';
import { TeamId } from '@/domain/branded-ids/team-id';
import { UnavailableShiftId } from '@/domain/branded-ids/unavailable-shift-id';
import { UsualSetupId } from '@/domain/branded-ids/usual-setup-id';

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

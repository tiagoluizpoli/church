import { describe, expect, it } from 'vitest';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import { IllegalStateTransitionError } from '@/modules/core/domain/errors/illegal-state-transition';
import { AvailabilityCheck } from '@/modules/scheduling/domain/entities/availability-check';

const churchId = '11111111-1111-4111-8111-111111111111' as ChurchId;
const cycleId = '22222222-2222-4222-8222-222222222222' as CycleId;
const ministryMembershipId = '33333333-3333-4333-8333-333333333333';

function buildCheck(): AvailabilityCheck {
  return new AvailabilityCheck({
    props: { churchId, cycleId, ministryMembershipId },
  });
}

describe('AvailabilityCheck entity (DL1-AC)', () => {
  it('DL1-AC-01 defaults state to pending', () => {
    const check = buildCheck();

    expect(check.state).toBe('pending');
    expect(check.confirmedAt).toBeUndefined();
    expect(check.churchId).toBe(churchId);
    expect(check.cycleId).toBe(cycleId);
    expect(check.ministryMembershipId).toBe(ministryMembershipId);
  });

  it('accepts an explicit initial state', () => {
    const check = new AvailabilityCheck({
      props: {
        churchId,
        cycleId,
        ministryMembershipId,
        state: 'confirmed',
      },
    });

    expect(check.state).toBe('confirmed');
  });

  it('DL1-AC-02 confirm() transitions pending → confirmed and sets confirmedAt even with zero unavailable shifts', () => {
    const check = buildCheck();

    check.confirm();

    expect(check.state).toBe('confirmed');
    expect(typeof check.confirmedAt).toBe('string');
  });

  it('DL1-AC-03 confirm() twice throws IllegalStateTransitionError', () => {
    const check = buildCheck();
    check.confirm();

    expect(() => check.confirm()).toThrow(IllegalStateTransitionError);
  });
});

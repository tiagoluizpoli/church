import { addMilliseconds, parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import type { ChurchModule } from '@/modules/core/domain/entities/church-module';
import {
  isDue,
  isHeldByLock,
  isIdle,
  planRun,
} from '@/modules/core/domain/services/modules/turn-off-plan';

const AT = parseInstant({ value: '2027-01-25T23:00:00.000Z' });
const hoursFrom = (hours: number) =>
  addMilliseconds({ instant: AT, milliseconds: hours * 60 * 60 * 1000 });

const on = (
  module: string,
  state: Partial<ChurchModule> = {},
): ChurchModule => ({
  module,
  isOn: true,
  changedAt: AT,
  turningOff: null,
  lockedSince: null,
  lockWaiting: null,
  dataDeletedAt: null,
  retention: {
    from: null,
    deletionOn: null,
    firstQueuedAt: null,
    lastQueuedAt: null,
    firstWarnedAt: null,
    lastWarnedAt: null,
  },
  ...state,
});

const turningOff = (
  latestAt: number | null,
  kind: 'requested' | 'automatic' = 'requested',
  appliesNotBefore = -1,
) => ({
  kind,
  requestedAt: hoursFrom(-2),
  appliesNotBefore: hoursFrom(appliesNotBefore),
  latestAt: latestAt === null ? null : hoursFrom(latestAt),
  requestedById: null,
});

const lockWaiting = (latestAt: number) => ({
  requestedAt: hoursFrom(-2),
  latestAt: hoursFrom(latestAt),
});

describe('isDue', () => {
  it('is due from its instant on, not before', () => {
    expect(isDue({ from: AT, at: AT })).toBe(true);
    expect(isDue({ from: hoursFrom(1), at: AT })).toBe(false);
  });
});

describe('isHeldByLock (#1918)', () => {
  const due = turningOff(null);
  const atOnce = { ...due, appliesNotBefore: due.requestedAt };
  const locked = { lockedSince: hoursFrom(-3) };
  const waiting = { lockWaiting: lockWaiting(20) };

  it.each([
    ['due, locked', { turningOff: due, ...locked }, true],
    ['due, its Lock waiting', { turningOff: due, ...waiting }, true],
    ['due, not locked', { turningOff: due }, false],
    [
      'not due yet, locked',
      { turningOff: turningOff(null, 'requested', 1), ...locked },
      false,
    ],
    [
      'asked inside a Trial, applying from its request, locked',
      { turningOff: atOnce, ...locked },
      false,
    ],
    ['no turn-off, locked', locked, false],
  ] satisfies [
    string,
    Partial<ChurchModule>,
    boolean,
  ][])('%s', (_, state, expected) => {
    expect(isHeldByLock({ state: on('scheduling', state), at: AT })).toBe(
      expected,
    );
  });
});

describe('planRun', () => {
  it('applies a due turn-off and a waiting Lock while no time block runs', () => {
    const off = on('scheduling', { turningOff: turningOff(null) });
    const lock = on('kids', { lockWaiting: lockWaiting(20) });
    const later = on('music', {
      turningOff: turningOff(null, 'requested', 1),
    });

    expect(
      planRun({ stored: [off, lock, later], at: AT, isRunning: false }),
    ).toEqual({ applyingOffs: [off], capping: [], applyingLocks: [lock] });
  });

  it('during a block, caps a due turn-off without a latest time and waits for the rest', () => {
    const uncapped = on('scheduling', { turningOff: turningOff(null) });
    const capped = on('music', { turningOff: turningOff(20) });
    const lock = on('kids', { lockWaiting: lockWaiting(20) });

    expect(
      planRun({ stored: [uncapped, capped, lock], at: AT, isRunning: true }),
    ).toEqual({ applyingOffs: [], capping: [uncapped], applyingLocks: [] });
  });

  it('during a block, applies what reached its latest time', () => {
    const off = on('scheduling', { turningOff: turningOff(0) });
    const lock = on('kids', { lockWaiting: lockWaiting(-1) });

    expect(planRun({ stored: [off, lock], at: AT, isRunning: true })).toEqual({
      applyingOffs: [off],
      capping: [],
      applyingLocks: [lock],
    });
  });

  it('never applies a Lock on a Module that turns off now, or that an automatic turn-off waits on', () => {
    const applying = on('scheduling', {
      turningOff: turningOff(null),
      lockWaiting: lockWaiting(-1),
    });
    const automatic = on('kids', {
      turningOff: turningOff(null, 'automatic', 1),
      lockWaiting: lockWaiting(-1),
    });

    expect(
      planRun({ stored: [applying, automatic], at: AT, isRunning: false }),
    ).toEqual({ applyingOffs: [applying], capping: [], applyingLocks: [] });
  });
});

describe('isIdle', () => {
  it('is idle only when the plan writes nothing', () => {
    const module = on('scheduling');
    const none = { applyingOffs: [], capping: [], applyingLocks: [] };

    expect(isIdle(none)).toBe(true);
    expect(isIdle({ ...none, applyingOffs: [module] })).toBe(false);
    expect(isIdle({ ...none, capping: [module] })).toBe(false);
    expect(isIdle({ ...none, applyingLocks: [module] })).toBe(false);
  });
});

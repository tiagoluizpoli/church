import { parseCalendarDay, parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { lockedModulesOffOn } from '@/modules/billing/domain/services/grace/locked-modules-off';
import type {
  ChurchModule,
  ModuleTurnOffKind,
} from '@/modules/core/domain/entities/church-module';

const instant = (value: string) => parseInstant({ value });
const LOCKED_SINCE = instant('2027-01-25T03:00:00.000Z');
const FEBRUARY = instant('2027-02-01T03:00:00.000Z');

const locked = (state: Partial<ChurchModule> = {}) =>
  ({
    module: 'scheduling',
    isOn: true,
    turningOff: null,
    lockedSince: LOCKED_SINCE,
    lockWaiting: null,
    ...state,
  }) as ChurchModule;

const turningOff = (kind: ModuleTurnOffKind) => ({
  kind,
  requestedAt: kind === 'automatic' ? FEBRUARY : LOCKED_SINCE,
  appliesNotBefore: FEBRUARY,
  latestAt: null,
  requestedById: null,
});

const offOn = (modules: ChurchModule[], today: string) =>
  lockedModulesOffOn({
    modules,
    at: instant(`${today}T12:00:00.000Z`),
    today: parseCalendarDay({ value: today }),
  });

describe('the 1st on which the locked Modules are turned off (#1912)', () => {
  it('is next month’s, across the year too', () => {
    expect(offOn([locked()], '2027-01-28')).toBe('2027-02-01');
    expect(offOn([locked()], '2027-12-31')).toBe('2028-01-01');
  });

  it('is today while the automatic turn-off waits for a running time block', () => {
    const waiting = locked({ turningOff: turningOff('automatic') });

    expect(offOn([locked(), waiting], '2027-02-01')).toBe('2027-02-01');
  });

  it('is today for a person’s month-end turn-off the Lock holds, and not before it is due', () => {
    const asked = locked({ turningOff: turningOff('requested') });

    expect(offOn([asked], '2027-01-28')).toBe('2027-02-01');
    expect(offOn([asked], '2027-02-01')).toBe('2027-02-01');
  });

  it('never counts a Module that is off', () => {
    const off = locked({ isOn: false, turningOff: turningOff('automatic') });

    expect(offOn([off], '2027-02-01')).toBe('2027-03-01');
  });
});

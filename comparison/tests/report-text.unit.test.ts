import { describe, expect, test } from 'bun:test';
import type { Report } from '@/report';
import { unstableCaptures, unstableSection } from '@/report-text';
import { type JourneyUnit, type ScreensUnit, unstableOf } from '@/unit';

const renderedOn = { start: '2026-12-12', end: '2026-12-12' };

const screens: ScreensUnit = {
  lane: 'screens',
  persona: 'member',
  viewport: 'phone',
  renderedOn,
  results: [
    { route: '/app', baselineUrl: '/app', branchUrl: '/app', status: 'same' },
    {
      route: '/app/people',
      baselineUrl: '/app/people',
      branchUrl: '/app/people',
      status: 'same',
      ...unstableOf({ stable: false }, { stable: true }),
    },
  ],
};

const journey: JourneyUnit = {
  lane: 'journey',
  journey: 'sign-out.church-lobby',
  persona: 'church-owner',
  viewport: 'desktop',
  renderedOn,
  stepCount: 1,
  steps: [
    {
      index: 1,
      name: 'press Sair',
      status: 'diff',
      baselineUrl: '/login',
      branchUrl: '/login',
      ...unstableOf({ stable: false }, { stable: false }),
    },
  ],
};

describe('unstable captures', () => {
  test('a capture that settled on both sides carries no flag', () => {
    expect(unstableOf({ stable: true }, { stable: true })).toEqual({});
    expect(unstableOf({ stable: true }, { stable: false })).toEqual({
      unstable: ['branch'],
    });
  });

  test('each unsettled route or step is named with its sides', () => {
    expect(unstableCaptures([screens, journey])).toEqual([
      '`/app/people` · member · phone (baseline)',
      '`journey:sign-out.church-lobby` · step 1 “press Sair” (baseline and branch)',
    ]);
  });

  test('the section lists them, up to a limit, and is absent without any', () => {
    const report = { unstable: ['a', 'b', 'c'] } as Pick<Report, 'unstable'>;
    expect(unstableSection(report as Report, 2)).toEqual([
      '',
      'Unstable captures (never settled; compared anyway, not a failure): 3.',
      '- a',
      '- b',
      '- and 1 more (report.md lists them all)',
    ]);
    expect(unstableSection({ unstable: [] } as unknown as Report)).toEqual([]);
  });
});

import { describe, expect, test } from 'bun:test';
import { parseBehaviourLog } from '@/behaviour-log';
import { decide } from '@/decision';
import type { RouteResult, Unit } from '@/unit';

function logWith(rows: string[]) {
  return parseBehaviourLog(
    [
      '## Log',
      '',
      '| Change | Child | Reason | Explains |',
      '| --- | --- | --- | --- |',
      ...rows,
    ].join('\n'),
  );
}

function same(route: string): RouteResult {
  return {
    route,
    baselineUrl: `/b${route}`,
    branchUrl: `/r${route}`,
    status: 'same',
  };
}

function unitOf(results: RouteResult[], overrides: Partial<Unit> = {}): Unit {
  return {
    lane: 'screens',
    persona: 'volunteer',
    viewport: 'phone',
    results,
    renderedOn: { start: '2026-12-10', end: '2026-12-10' },
    ...overrides,
  };
}

describe('decide', () => {
  test('a run where every route looks the same passes with nothing listed', () => {
    expect(
      decide({
        units: [unitOf([same('/login'), same('/app')])],
        routes: ['/login', '/app'],
        log: [],
      }),
    ).toEqual({ pass: true, explained: [], unexplained: [] });
  });

  const images = {
    baseline: 'baseline/login.png',
    branch: 'branch/login.png',
    diff: 'diff/login.png',
  };
  const differs: RouteResult = {
    ...same('/login'),
    status: 'diff',
    images,
  };

  test('a screen that differs fails the run, with its images', () => {
    expect(
      decide({ units: [unitOf([differs])], routes: ['/login'], log: [] }),
    ).toEqual({
      pass: false,
      explained: [],
      unexplained: [
        {
          kind: 'screen',
          persona: 'volunteer',
          viewport: 'phone',
          route: '/login',
          baselineUrl: '/b/login',
          branchUrl: '/r/login',
          images,
        },
      ],
    });
  });

  test('a logged difference passes and is still listed with its entry', () => {
    const log = logWith([
      '| Login copy | #1600 | owner decided | `route:/login · persona:* · viewport:phone` |',
    ]);

    const decision = decide({
      units: [unitOf([differs])],
      routes: ['/login'],
      log,
    });

    expect(decision.pass).toBe(true);
    expect(decision.unexplained).toEqual([]);
    expect(decision.explained).toEqual([
      {
        kind: 'screen',
        persona: 'volunteer',
        viewport: 'phone',
        route: '/login',
        baselineUrl: '/b/login',
        branchUrl: '/r/login',
        images,
        explainedBy: {
          change: 'Login copy',
          child: '#1600',
          key: 'route:/login · persona:* · viewport:phone',
        },
      },
    ]);
  });

  const billing: RouteResult = {
    route: '/app/billing',
    baselineUrl: null,
    branchUrl: '/r/app/billing',
    status: 'missing',
    missingOn: 'baseline',
  };
  const dashboard: RouteResult = {
    route: '/app/dashboard',
    baselineUrl: '/b/app/dashboard',
    branchUrl: null,
    status: 'missing',
    missingOn: 'branch',
  };

  test('a route only one side has fails unless logged as new or removed', () => {
    const units = [unitOf([billing, dashboard])];
    const routes = ['/app/billing'];

    const unlogged = decide({ units, routes, log: [] });
    const logged = decide({
      units,
      routes,
      log: logWith([
        '| Billing | #1700 | owner decided | `new:/app/billing`<br>`removed:/app/dashboard` |',
      ]),
    });

    expect(unlogged.pass).toBe(false);
    expect(
      unlogged.unexplained.map(({ kind, route }) => [kind, route]),
    ).toEqual([
      ['new', '/app/billing'],
      ['removed', '/app/dashboard'],
    ]);
    expect(logged.pass).toBe(true);
    expect(logged.explained.map(({ explainedBy }) => explainedBy?.key)).toEqual(
      ['new:/app/billing', 'removed:/app/dashboard'],
    );
  });

  test('a failed capture fails the run whatever the log says', () => {
    const failed: RouteResult = {
      ...same('/login'),
      status: 'missing',
      error: 'page.goto: Timeout 30000ms exceeded',
    };

    const decision = decide({
      units: [unitOf([failed])],
      routes: ['/login'],
      log: logWith([
        '| Any | #1 | owner decided | `route:* · persona:* · viewport:*` |',
      ]),
    });

    expect(decision.pass).toBe(false);
    expect(decision.unexplained).toEqual([
      {
        kind: 'not-captured',
        persona: 'volunteer',
        viewport: 'phone',
        route: '/login',
        baselineUrl: '/b/login',
        branchUrl: '/r/login',
        error: 'page.goto: Timeout 30000ms exceeded',
      },
    ]);
  });

  test('a branch route a unit never captured fails unless logged as new or removed', () => {
    const units = [
      unitOf([same('/login')], { persona: 'member', viewport: 'desktop' }),
    ];
    const routes = ['/login', '/app/billing'];

    const uncovered = decide({ units, routes, log: [] });
    const logged = decide({
      units,
      routes,
      log: logWith([
        '| Billing | #1700 | owner decided | `new:/app/billing` |',
      ]),
    });

    expect(uncovered).toEqual({
      pass: false,
      explained: [],
      unexplained: [
        {
          kind: 'uncovered',
          persona: 'member',
          viewport: 'desktop',
          route: '/app/billing',
        },
      ],
    });
    expect(logged.pass).toBe(true);
    expect(
      logged.explained.map(({ kind, explainedBy }) => [kind, explainedBy?.key]),
    ).toEqual([['uncovered', 'new:/app/billing']]);
  });

  test('a unit that ran across midnight makes the run invalid, even when everything matches', () => {
    const decision = decide({
      units: [
        unitOf([same('/login')], {
          renderedOn: { start: '2026-12-10', end: '2026-12-11' },
        }),
      ],
      routes: ['/login'],
      log: [],
    });

    expect(decision).toEqual({
      pass: false,
      explained: [],
      unexplained: [],
      invalid:
        'The run crossed midnight (2026-12-10, 2026-12-11 in America/Sao_Paulo): run it again.',
    });
  });

  test('units rendered on different days make the run invalid', () => {
    const decision = decide({
      units: [
        unitOf([same('/login')]),
        unitOf([same('/login')], {
          persona: 'member',
          renderedOn: { start: '2026-12-11', end: '2026-12-11' },
        }),
      ],
      routes: ['/login'],
      log: [],
    });

    expect(decision.pass).toBe(false);
    expect(decision.invalid).toContain('2026-12-10, 2026-12-11');
  });

  test('an expected persona and viewport with no unit fails the run', () => {
    const decision = decide({
      units: [unitOf([same('/login')])],
      routes: ['/login'],
      log: [],
      expected: [
        { persona: 'volunteer', viewport: 'phone' },
        { persona: 'volunteer', viewport: 'desktop' },
      ],
    });

    expect(decision.pass).toBe(false);
    expect(decision.unexplained).toEqual([
      {
        kind: 'unit-not-run',
        persona: 'volunteer',
        viewport: 'desktop',
        route: '*',
      },
    ]);
  });
});

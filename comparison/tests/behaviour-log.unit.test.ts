import { describe, expect, test } from 'bun:test';
import { explain, parseBehaviourLog } from '@/behaviour-log';

function logWith(rows: string[]): string {
  return [
    '# Modules behaviour changes',
    '',
    '## Log',
    '',
    '| Change | Child | Reason | Explains |',
    '| --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
}

describe('parseBehaviourLog', () => {
  test('reads every key of a row, in order', () => {
    const log = parseBehaviourLog(
      logWith([
        '| The schedules list moves | #1600 | no other way ([spec](https://x.test)) | `move:/app/schedules → /app/ministries/$ministryId/schedules`<br>`route:/app/ministries/$ministryId/schedules · persona:* · viewport:*` |',
      ]),
    );

    expect(log).toEqual([
      {
        change: 'The schedules list moves',
        child: '#1600',
        reason: 'no other way ([spec](https://x.test))',
        keys: [
          {
            kind: 'move',
            from: '/app/schedules',
            to: '/app/ministries/$ministryId/schedules',
            text: 'move:/app/schedules → /app/ministries/$ministryId/schedules',
          },
          {
            kind: 'route',
            route: '/app/ministries/$ministryId/schedules',
            persona: '*',
            viewport: '*',
            text: 'route:/app/ministries/$ministryId/schedules · persona:* · viewport:*',
          },
        ],
      },
    ]);
  });

  test('reads a route, new or removed path without its closing slash; `/` stays', () => {
    const [entry] = parseBehaviourLog(
      logWith([
        '| c | #1 | r | `route:/app/people/ · persona:* · viewport:*` `new:/app/people/` `removed:/app/schedules/` `route:/ · persona:* · viewport:*` |',
      ]),
    );

    expect(entry?.keys).toMatchObject([
      { route: '/app/people' },
      { route: '/app/people' },
      { route: '/app/schedules' },
      { route: '/' },
    ]);
  });

  test('reads new, removed and journey keys', () => {
    const [entry] = parseBehaviourLog(
      logWith([
        '| Billing arrives | #1700 | owner decided ([decision](https://x.test)) | `new:/app/billing`<br>`removed:/app/dashboard`<br>`journey:sign-in.wrong-password` |',
      ]),
    );

    expect(entry?.keys).toEqual([
      { kind: 'new', route: '/app/billing', text: 'new:/app/billing' },
      {
        kind: 'removed',
        route: '/app/dashboard',
        text: 'removed:/app/dashboard',
      },
      {
        kind: 'journey',
        id: 'sign-in.wrong-password',
        text: 'journey:sign-in.wrong-password',
      },
    ]);
  });

  test('reads an operation without an id, named by method and path', () => {
    const [entry] = parseBehaviourLog(
      logWith([
        '| x | #1 | y | `api:GET /api/auth/{*}`<br>`api:POST /webhooks/payments/asaas` |',
      ]),
    );
    expect(
      entry?.keys.map((key) => key.kind === 'api' && key.operationId),
    ).toEqual(['GET /api/auth/{*}', 'POST /webhooks/payments/asaas']);
  });

  test('reads api:<operationId> keys', () => {
    const [entry] = parseBehaviourLog(
      logWith([
        '| API response renamed | #1653 | owner decided ([spec](https://x.test)) | `api:listMinistries` |',
      ]),
    );

    expect(entry?.keys).toEqual([
      {
        kind: 'api',
        operationId: 'listMinistries',
        text: 'api:listMinistries',
      },
    ]);
  });

  test('an empty log has no entries', () => {
    expect(parseBehaviourLog(logWith([]))).toEqual([]);
  });

  test('refuses a key in no known format, naming it', () => {
    expect(() =>
      parseBehaviourLog(
        logWith(['| x | #1 | no other way | `route:/app · viewport:phone` |']),
      ),
    ).toThrow('`route:/app · viewport:phone`');
    expect(() =>
      parseBehaviourLog(
        logWith(['| x | #1 | no other way | `unknown:listMinistries` |']),
      ),
    ).toThrow('behaviour log: unreadable key `unknown:listMinistries`');
    expect(() =>
      parseBehaviourLog(logWith(['| x | #1 | no other way | `api:` |'])),
    ).toThrow('behaviour log: unreadable key `api:`');
  });
});

describe('explain', () => {
  const log = parseBehaviourLog(
    logWith([
      '| Phone nav | #1601 | no other way | `route:* · persona:volunteer · viewport:phone` |',
      '| Schedules | #1602 | no other way | `route:/app/schedules/* · persona:* · viewport:*` |',
      '| Dashboard | #1603 | owner decided | `route:/app/dashboard · persona:church-owner · viewport:desktop` |',
      '| Billing | #1604 | owner decided | `new:/app/billing`<br>`removed:/app/dashboard` |',
    ]),
  );

  test('a wildcard route stands for any route', () => {
    expect(
      explain(log, {
        kind: 'screen',
        route: '/app/people/$memberId',
        persona: 'volunteer',
        viewport: 'phone',
      })?.key.text,
    ).toBe('route:* · persona:volunteer · viewport:phone');
  });

  test('a wildcard after a path stands for anything below it, not the path itself', () => {
    const below = explain(log, {
      kind: 'screen',
      route: '/app/schedules/$ministryId/$cycleId/assign',
      persona: 'leader',
      viewport: 'desktop',
    });
    const itself = explain(log, {
      kind: 'screen',
      route: '/app/schedules',
      persona: 'leader',
      viewport: 'desktop',
    });

    expect(below?.entry.child).toBe('#1602');
    expect(itself).toBeUndefined();
  });

  test('every part of an exact key must match', () => {
    const screen = {
      kind: 'screen',
      route: '/app/dashboard',
      persona: 'church-owner',
      viewport: 'desktop',
    } as const;

    expect(explain(log, screen)?.entry.child).toBe('#1603');
    expect(explain(log, { ...screen, viewport: 'phone' })).toBeUndefined();
    expect(explain(log, { ...screen, persona: 'member' })).toBeUndefined();
    expect(
      explain(log, { ...screen, route: '/app/dashboard/x' }),
    ).toBeUndefined();
  });

  test('new and removed keys explain only routes on that side', () => {
    expect(explain(log, { kind: 'new', route: '/app/billing' })?.key.text).toBe(
      'new:/app/billing',
    );
    expect(
      explain(log, { kind: 'removed', route: '/app/dashboard' })?.key.text,
    ).toBe('removed:/app/dashboard');
    expect(
      explain(log, { kind: 'removed', route: '/app/billing' }),
    ).toBeUndefined();
    expect(
      explain(log, { kind: 'new', route: '/app/dashboard' }),
    ).toBeUndefined();
  });

  test('a new or removed key does not explain a screen that differs', () => {
    expect(
      explain(log, {
        kind: 'screen',
        route: '/app/billing',
        persona: 'member',
        viewport: 'desktop',
      }),
    ).toBeUndefined();
  });
});

describe('explain, journeys', () => {
  const log = parseBehaviourLog(
    logWith([
      '| Sign-out moved | #1601 | no other way ([spec](https://x)) | `journey:sign-out.account-menu` |',
      '| People reworked | #1602 | owner decided ([ok](https://x)) | `journey:browse-people.*` |',
    ]),
  );

  test('a journey key explains that journey only', () => {
    expect(
      explain(log, { kind: 'journey', id: 'sign-out.account-menu' })?.entry
        .child,
    ).toBe('#1601');
    expect(
      explain(log, { kind: 'journey', id: 'sign-out.church-lobby' }),
    ).toBeUndefined();
  });

  test('`*` in a journey key stands for any part of the id', () => {
    expect(
      explain(log, { kind: 'journey', id: 'browse-people.admin.ministry' })?.key
        .text,
    ).toBe('journey:browse-people.*');
  });

  test('a journey key never explains a screen', () => {
    expect(
      explain(log, {
        kind: 'screen',
        route: '/app/people',
        persona: '*',
        viewport: 'desktop',
      }),
    ).toBeUndefined();
  });

  test('an api key is ignored when matching differences', () => {
    const apiLog = parseBehaviourLog(
      logWith([
        '| API payload changed | #1653 | owner decided ([ok](https://x)) | `api:listMinistries` |',
      ]),
    );

    expect(
      explain(apiLog, {
        kind: 'screen',
        route: '/app/ministries',
        persona: 'church-owner',
        viewport: 'desktop',
      }),
    ).toBeUndefined();
    expect(
      explain(apiLog, { kind: 'new', route: '/app/ministries' }),
    ).toBeUndefined();
    expect(
      explain(apiLog, { kind: 'removed', route: '/app/ministries' }),
    ).toBeUndefined();
    expect(
      explain(apiLog, { kind: 'journey', id: 'browse-ministries.open' }),
    ).toBeUndefined();
  });
});

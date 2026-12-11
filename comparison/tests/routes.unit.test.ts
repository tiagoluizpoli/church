import { describe, expect, test } from 'bun:test';
import { parseBehaviourLog } from '@/behaviour-log';
import { parseRouteFiles, parseRouteTree, planRoutes } from '@/routes';

// The shape `@tanstack/router-plugin` writes to `routeTree.gen.ts`.
const ROUTE_TREE = `
export interface FileRoutesByFullPath {
  '/': typeof IndexRoute
  '/app': typeof AppActiveChurchRouteWithChildren
  '/app/': typeof AppActiveChurchIndexRoute
  '/app/people/$memberId': typeof AppPeopleMemberIdRoute
}
export interface FileRoutesByTo {
  '/': typeof IndexRoute
  '/app': typeof AppActiveChurchIndexRoute
  '/login': typeof LoginRoute
  '/app/people/$memberId': typeof AppPeopleMemberIdRoute
  '/app/schedules/$ministryId/$cycleId': typeof AppSchedulesPrepareIndexRoute
}
export interface FileRoutesById {
  '__root__': typeof rootRouteImport
  '/app/_active-church': typeof AppActiveChurchRouteWithChildren
}
`;

describe('parseRouteTree', () => {
  test('lists every path a link can reach, once, without layouts', () => {
    expect(parseRouteTree(ROUTE_TREE)).toEqual([
      '/',
      '/app',
      '/login',
      '/app/people/$memberId',
      '/app/schedules/$ministryId/$cycleId',
    ]);
  });

  test('refuses a file without the route list', () => {
    expect(() => parseRouteTree('export const x = 1')).toThrow(
      'FileRoutesByTo',
    );
  });
});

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

describe('planRoutes', () => {
  test('a route on both sides is compared with itself', () => {
    expect(
      planRoutes({
        baselineRoutes: ['/login'],
        branchRoutes: ['/login'],
        log: [],
      }),
    ).toEqual([{ route: '/login', baseline: '/login', branch: '/login' }]);
  });

  test('a moved route compares the old path on the baseline with the new path on the branch', () => {
    const log = logWith([
      '| Moves | #1600 | no other way | `move:/app/schedules → /app/ministries/$ministryId/schedules` |',
    ]);

    expect(
      planRoutes({
        baselineRoutes: ['/app/schedules', '/login'],
        branchRoutes: ['/app/ministries/$ministryId/schedules', '/login'],
        log,
      }),
    ).toEqual([
      {
        route: '/app/ministries/$ministryId/schedules',
        baseline: '/app/schedules',
        branch: '/app/ministries/$ministryId/schedules',
      },
      { route: '/login', baseline: '/login', branch: '/login' },
    ]);
  });

  test('a route only one side has is planned with the other side empty', () => {
    expect(
      planRoutes({
        baselineRoutes: ['/app/dashboard', '/login'],
        branchRoutes: ['/app/billing', '/login'],
        log: [],
      }),
    ).toEqual([
      { route: '/app/billing', baseline: null, branch: '/app/billing' },
      { route: '/login', baseline: '/login', branch: '/login' },
      { route: '/app/dashboard', baseline: '/app/dashboard', branch: null },
    ]);
  });

  test('a move whose old path the baseline lacks leaves the new path branch-only', () => {
    const log = logWith([
      '| Moves | #1600 | no other way | `move:/app/nowhere → /app/billing` |',
    ]);

    expect(
      planRoutes({ baselineRoutes: [], branchRoutes: ['/app/billing'], log }),
    ).toEqual([
      { route: '/app/billing', baseline: null, branch: '/app/billing' },
    ]);
  });
});

describe('parseRouteFiles', () => {
  test("names each reachable route's file, through its const and import", () => {
    const source = `import { Route as LoginRouteImport } from './routes/login'
import { Route as AppActiveChurchIndexRouteImport } from './routes/app/_active-church/index'
import { Route as AppPeopleRouteImport } from './routes/app/people'
export interface FileRoutesByTo {
  '/app': typeof AppActiveChurchIndexRoute
  '/login': typeof LoginRoute
  '/app/people': typeof AppPeopleRouteWithChildren
  '/app/people/$memberId': typeof AppPeopleMemberIdRoute
}
`;
    expect(Object.fromEntries(parseRouteFiles(source))).toEqual({
      '/app': 'apps/web/src/routes/app/_active-church/index',
      '/login': 'apps/web/src/routes/login',
      '/app/people': 'apps/web/src/routes/app/people',
    });
  });
});

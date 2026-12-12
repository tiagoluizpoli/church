import { describe, expect, test } from 'bun:test';
import type { Finding } from '@/decision';
import {
  COMMENT_LIMIT,
  COMMENT_MARKER,
  findOwnComment,
  renderComment,
  renderStatus,
} from '@/pr-comment';
import type { Report } from '@/report';

const COMMIT = '0123456789abcdef0123456789abcdef01234567';

function finding(overrides: Partial<Finding> = {}): Finding {
  return {
    kind: 'screen',
    persona: 'member',
    viewport: 'phone',
    route: '/schedules',
    images: { baseline: 'a.png', branch: 'b.png', diff: 'c.png' },
    ...overrides,
  };
}

function reportOf(overrides: Partial<Report> = {}): Report {
  return {
    pass: true,
    explained: [],
    unexplained: [],
    commit: COMMIT,
    pending: [],
    counts: { units: 14, screens: 630, same: 630 },
    ...overrides,
  };
}

const imageUrl = (f: Finding, side: string) =>
  `https://img.example/${f.persona}-${f.viewport}${f.route}/${side}.png`;

describe('renderComment', () => {
  test('a clean report names the commit, passes, and starts with the marker', () => {
    const body = renderComment({
      report: reportOf(),
      repo: 'o/r',
      run: 'run1',
      imageUrl,
    });
    expect(body.startsWith(COMMENT_MARKER)).toBe(true);
    expect(body).toContain('PASS');
    expect(body).toContain(
      `[\`0123456789ab\`](https://github.com/o/r/commit/${COMMIT})`,
    );
    expect(body).toContain('### Unexplained (0)');
    expect(body).toContain('### Explained (0)');
  });

  test('a journey step is named by journey and step; journeys and coverage are summed up', () => {
    const body = renderComment({
      report: reportOf({
        pass: false,
        unexplained: [
          finding({
            kind: 'journey-step',
            persona: 'church-owner',
            viewport: 'desktop',
            route: '/login',
            journey: 'sign-out.account-menu',
            step: { index: 3, name: 'choose Sair' },
            images: { diff: 'c.png' },
          }),
        ],
        counts: { units: 1, screens: 0, same: 0, journeys: 1, steps: 4 },
        journeys: {
          mode: 'affected',
          selected: [{ id: 'sign-out.account-menu', reasons: ['x'] }],
        },
        coverage: {
          pass: true,
          strict: false,
          errors: [],
          gaps: ['people.b'],
          counts: {
            leaves: 3,
            e2e: 1,
            harness: 2,
            journeys: 1,
            notCompared: 0,
          },
        },
      }),
      repo: 'o/r',
      run: 'run1',
      imageUrl,
    });
    expect(body).toContain(
      '- **journey-step** `journey:sign-out.account-menu` · step 3 “choose Sair” · church-owner · desktop — [diff](',
    );
    expect(body).toContain('1 journeys (4 steps)');
    expect(body).toContain('Journeys (affected): 1 selected.');
    expect(body).toContain(
      'Coverage passes: 3 leaves: 1 E2E, 1/2 harness journeys written (1 to go), 0 not compared; 0 errors, gaps reported only.',
    );
  });

  test('unstable captures are listed and never fail a passing run', () => {
    const body = renderComment({
      report: reportOf({ unstable: ['`/app` · member · phone (branch)'] }),
      repo: 'o/r',
      run: 'run1',
      imageUrl,
    });
    expect(body).toContain('PASS');
    expect(body).toContain('Unstable captures');
    expect(body).toContain('- `/app` · member · phone (branch)');
  });

  test('an unexplained difference fails and links its three images', () => {
    const body = renderComment({
      report: reportOf({ pass: false, unexplained: [finding()] }),
      repo: 'o/r',
      run: 'run1',
      imageUrl,
    });
    expect(body).toContain('FAIL');
    expect(body).toContain('### Unexplained (1)');
    expect(body).toContain(
      '`/schedules` · member · phone — [baseline](https://img.example/member-phone/schedules/baseline.png) · [branch](https://img.example/member-phone/schedules/branch.png) · [diff](https://img.example/member-phone/schedules/diff.png)',
    );
  });

  test('an explained difference names the log entry that explains it', () => {
    const body = renderComment({
      report: reportOf({
        explained: [
          finding({
            explainedBy: {
              change: 'Schedules move',
              child: '#1600',
              key: 'route:/schedules · persona:* · viewport:*',
            },
          }),
        ],
      }),
      repo: 'o/r',
      run: 'run1',
      imageUrl,
    });
    expect(body).toContain('### Explained (1)');
    expect(body).toContain(
      'Schedules move (#1600, `route:/schedules · persona:* · viewport:*`)',
    );
  });

  test('an invalid run says why, and a failed capture shows its error', () => {
    const body = renderComment({
      report: reportOf({
        pass: false,
        invalid: 'units rendered on different days',
        unexplained: [
          finding({
            kind: 'not-captured',
            images: undefined,
            error: 'timeout',
          }),
        ],
      }),
      repo: 'o/r',
      run: 'run1',
      imageUrl,
    });
    expect(body).toContain('INVALID');
    expect(body).toContain('units rendered on different days');
    expect(body).toContain(
      '**not-captured** `/schedules` · member · phone — timeout',
    );
  });

  test('a report too long for one comment is cut, saying how many were left out', () => {
    const many = Array.from({ length: 2000 }, (_, index) =>
      finding({ route: `/route-${index}` }),
    );
    const body = renderComment({
      report: reportOf({ pass: false, unexplained: many }),
      repo: 'o/r',
      run: 'run1',
      imageUrl,
    });
    expect(body.length).toBeLessThanOrEqual(COMMENT_LIMIT);
    expect(body).toMatch(/…and \d+ more unexplained/);
    expect(body).toContain('### Unexplained (2000)');
  });
});

describe('renderStatus', () => {
  test('a running run names the commit and carries the marker', () => {
    const body = renderStatus({
      state: 'running',
      commit: COMMIT,
      repo: 'o/r',
      detail: 'started on laptop',
    });
    expect(body.startsWith(COMMENT_MARKER)).toBe(true);
    expect(body).toContain('RUNNING');
    expect(body).toContain('0123456789ab');
    expect(body).toContain('started on laptop');
  });
});

describe('findOwnComment', () => {
  const comments = [
    { id: 1, body: 'looks good', user: { login: 'owner' } },
    { id: 2, body: `${COMMENT_MARKER}\nold`, user: { login: 'someone-else' } },
    { id: 3, body: `${COMMENT_MARKER}\nmine`, user: { login: 'owner' } },
  ];

  test('finds the marked comment written by this login', () => {
    expect(findOwnComment(comments, 'owner')).toBe(3);
  });

  test('ignores a marked comment by someone else, and finds none without one', () => {
    expect(findOwnComment(comments.slice(0, 2), 'owner')).toBeUndefined();
  });

  test('takes the first when there are several, so the others are left alone', () => {
    expect(
      findOwnComment(
        [
          ...comments,
          { id: 9, body: COMMENT_MARKER, user: { login: 'owner' } },
        ],
        'owner',
      ),
    ).toBe(3);
  });
});

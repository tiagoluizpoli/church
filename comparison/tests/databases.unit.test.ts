import { describe, expect, test } from 'bun:test';
import { databaseName, LOCAL_SERVER_URL, pickServerUrl } from '@/databases';

describe('databaseName', () => {
  test('names a run side purpose outside the worktree namespace', () => {
    expect(
      databaseName({
        run: 'ab12cd34',
        side: 'branch',
        purpose: { journey: 3 },
      }),
    ).toBe('comparison_ab12cd34_branch_journey_3');
    expect(
      databaseName({ run: 'ab12cd34', side: 'baseline', purpose: 'template' }),
    ).toBe('comparison_ab12cd34_baseline_template');
  });

  test('refuses a run id that could break out of the name', () => {
    expect(() =>
      databaseName({ run: 'x"; drop', side: 'branch', purpose: 'screens' }),
    ).toThrow();
  });
});

describe('pickServerUrl', () => {
  const shared = () => 'postgresql://church@homelab:5432';

  test('uses the local throwaway Postgres when Docker is available', () => {
    expect(pickServerUrl({ docker: true, shared })).toEqual({
      url: LOCAL_SERVER_URL,
      local: true,
    });
  });

  test('falls back to the shared Postgres without Docker', () => {
    expect(pickServerUrl({ docker: false, shared })).toEqual({
      url: 'postgresql://church@homelab:5432',
      local: false,
    });
  });

  test('reads the shared Postgres only when it falls back', () => {
    let read = 0;
    pickServerUrl({
      docker: true,
      shared: () => {
        read += 1;
        return '';
      },
    });
    expect(read).toBe(0);
  });
});

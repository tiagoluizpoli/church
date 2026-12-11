import { describe, expect, test } from 'bun:test';
import { databaseName } from '@/databases';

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

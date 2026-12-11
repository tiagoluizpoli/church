import { describe, expect, test } from 'bun:test';
import { gateState, nextAction } from '@/watch-pr';

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);

describe('nextAction', () => {
  test('starts a run once the gate passes on a head commit not yet started', () => {
    expect(nextAction({ state: 'OPEN', head: A, gate: 'pass' })).toBe('start');
  });

  test('waits while the gate is pending or failed', () => {
    expect(nextAction({ state: 'OPEN', head: A, gate: 'pending' })).toBe(
      'wait',
    );
    expect(nextAction({ state: 'OPEN', head: A, gate: 'fail' })).toBe('wait');
  });

  test('a new push cancels the running run at once, before its gate passes', () => {
    expect(
      nextAction({
        state: 'OPEN',
        head: B,
        gate: 'pending',
        started: A,
        running: A,
      }),
    ).toBe('cancel');
  });

  test('never starts the same head commit twice', () => {
    expect(
      nextAction({
        state: 'OPEN',
        head: A,
        gate: 'pass',
        started: A,
        running: A,
      }),
    ).toBe('wait');
    expect(
      nextAction({ state: 'OPEN', head: A, gate: 'pass', started: A }),
    ).toBe('wait');
  });

  test('starts the new head after the old run was cancelled', () => {
    expect(
      nextAction({ state: 'OPEN', head: B, gate: 'pass', started: A }),
    ).toBe('start');
  });

  test('stops watching a merged or closed PR', () => {
    expect(nextAction({ state: 'MERGED', head: A, gate: 'pass' })).toBe('stop');
    expect(
      nextAction({ state: 'CLOSED', head: A, gate: 'pass', running: A }),
    ).toBe('stop');
  });
});

describe('gateState', () => {
  const run = (name: string, status: string, conclusion: string | null) => ({
    name,
    status,
    conclusion,
  });
  const GATE = 'Develop Gate (Fast + Affected)';

  test("reads the Develop Gate check from the head commit's check runs", () => {
    expect(
      gateState([
        run(
          'Develop Gate / Fast + Affected (non-browser)',
          'completed',
          'success',
        ),
        run(GATE, 'completed', 'success'),
      ]),
    ).toBe('pass');
    expect(gateState([run(GATE, 'completed', 'failure')])).toBe('fail');
    expect(gateState([run(GATE, 'completed', 'cancelled')])).toBe('fail');
    expect(gateState([run(GATE, 'completed', 'timed_out')])).toBe('fail');
    expect(gateState([run(GATE, 'in_progress', null)])).toBe('pending');
    expect(gateState([run(GATE, 'queued', null)])).toBe('pending');
    expect(gateState([run('other', 'completed', 'success')])).toBe('pending');
  });
});

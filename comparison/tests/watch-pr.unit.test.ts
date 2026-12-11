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
  test('reads the Develop Gate check from gh pr checks', () => {
    const checks = [
      { name: 'Develop Gate / Fast + Affected (non-browser)', bucket: 'pass' },
      { name: 'Develop Gate (Fast + Affected)', bucket: 'pass' },
    ];
    expect(gateState(checks)).toBe('pass');
    expect(
      gateState([{ name: 'Develop Gate (Fast + Affected)', bucket: 'fail' }]),
    ).toBe('fail');
    expect(
      gateState([{ name: 'Develop Gate (Fast + Affected)', bucket: 'cancel' }]),
    ).toBe('fail');
    expect(
      gateState([
        { name: 'Develop Gate (Fast + Affected)', bucket: 'pending' },
      ]),
    ).toBe('pending');
    expect(gateState([{ name: 'other', bucket: 'pass' }])).toBe('pending');
  });
});

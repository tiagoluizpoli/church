import { describe, expect, test } from 'bun:test';
import { journeyOrigin, rerouted } from '@/run-journey';

describe('a journey’s API server', () => {
  test('keeps the side’s API host, so its cookies apply, on its own port', () => {
    expect(
      journeyOrigin({
        serverUrl: 'http://church-branch.localhost:3000',
        port: 41234,
      }),
    ).toBe('http://church-branch.localhost:41234');
  });

  test('requests to the side’s API go to the journey’s port, the rest stays', () => {
    const from = 'http://api.localhost:3000';
    const to = 'http://api.localhost:41234';
    expect(rerouted({ url: `${from}/api/v1/people?x=1`, from, to })).toBe(
      `${to}/api/v1/people?x=1`,
    );
    expect(rerouted({ url: 'http://web.localhost:5173/app', from, to })).toBe(
      'http://web.localhost:5173/app',
    );
  });
});

import { describe, expect, test } from 'bun:test';
import { makeChurchAdmin, postOpenCycle, setUserName } from '@/app-calls';
import type { StepContext } from '@/journey';

/** A side whose server has only `routes`; anything else answers 404. */
function side(routes: string[], status = 200) {
  const calls: string[] = [];
  const api = async (path: string, init: { method: string }) => {
    const call = `${init.method} ${path}`;
    calls.push(call);
    const answer = routes.includes(call) ? status : 404;
    return {
      status: () => answer,
      ok: () => answer < 300,
      text: async () => '',
    };
  };
  return { calls, context: { api } as unknown as StepContext };
}

describe('a route the two sides name differently', () => {
  test('a side with the new route gets only that call', async () => {
    const branch = side(['POST /api/v1/admin/cycles/c1/open']);
    await postOpenCycle(branch.context, 'c1');
    expect(branch.calls).toEqual(['POST /api/v1/admin/cycles/c1/open']);
  });

  test('a side that answers 404 to the new route gets the old one', async () => {
    const baseline = side(['POST /api/v1/admin/cycles/c1/send']);
    await postOpenCycle(baseline.context, 'c1');
    expect(baseline.calls).toEqual([
      'POST /api/v1/admin/cycles/c1/open',
      'POST /api/v1/admin/cycles/c1/send',
    ]);
    const admin = side(['PATCH /api/v1/people/m1/church-access']);
    await makeChurchAdmin(admin.context, 'm1');
    expect(admin.calls).toEqual([
      'POST /api/v1/people/m1/access-roles',
      'PATCH /api/v1/people/m1/church-access',
    ]);
  });

  test('a refusal other than 404 does not try the old route', async () => {
    const branch = side(['POST /api/v1/admin/cycles/c1/open'], 409);
    await expect(postOpenCycle(branch.context, 'c1')).rejects.toThrow('409');
    expect(branch.calls).toHaveLength(1);
  });
});

describe('setUserName', () => {
  const withRows = (count: number) =>
    ({
      query: async () => Array.from({ length: count }, () => ({ id: 'u' })),
    }) as unknown as StepContext;

  test('fails unless exactly one User changed', async () => {
    const input = { email: 'a@b.test', name: 'A' };
    await setUserName(withRows(1), input);
    await expect(setUserName(withRows(0), input)).rejects.toThrow('0 rows');
    await expect(setUserName(withRows(2), input)).rejects.toThrow('2 rows');
  });
});

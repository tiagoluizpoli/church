import {
  assignment,
  member,
  ministryInvitation,
  securityLog,
  session,
} from '@church/db';
import { env } from '@church/env/server';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { denied } from './matrix';
import type { PersonaKey } from './personas';
import { ministryInvitationRows } from './rows/ministry-invitations.rows';
import { buildMatrixWorld, type MatrixWorld } from './world';
import { testDb } from '@/tests/integration/repositories/setup';

const UNKNOWN_ID = '99999999-9999-4999-8999-999999999999';
const IDEMPOTENCY_KEY = '88888888-8888-4888-8888-888888888888';

let world: MatrixWorld;

beforeAll(async () => {
  world = await buildMatrixWorld();
}, 300_000);

afterAll(() => world?.app.close());

interface AskInput {
  as: PersonaKey;
  method?: 'POST' | 'DELETE';
  url: string;
  body?: object;
}

const ask = ({ as, method = 'POST', url, body }: AskInput) =>
  world.app.inject({
    method,
    url: `/api/v1${url}`,
    headers: {
      origin: env.CORS_ORIGIN,
      cookie: world.personas[as].cookie ?? '',
    },
    ...(body && { payload: body }),
  });

/** What a refusal says, as the matrix rows write it. */
const answerOf = ({ statusCode, json }: Awaited<ReturnType<typeof ask>>) =>
  denied(statusCode, json().error);

describe('selecting a Church the caller is not in (#1976)', () => {
  const select = (churchId: string) =>
    ask({
      as: 'secondChurchAdmin',
      url: '/active-church/select',
      body: { churchId },
    });

  /** What a selection writes: each session's Church, each Membership's last visit. */
  const selectionsOf = async (userId: string) => ({
    sessions: await testDb
      .select({ id: session.id, churchId: session.activeOrganizationId })
      .from(session)
      .where(eq(session.userId, userId))
      .orderBy(session.id),
    visits: await testDb
      .select({ id: member.id, lastOpenedAt: member.lastOpenedAt })
      .from(member)
      .where(eq(member.userId, userId))
      .orderBy(member.id),
  });

  it('answers another Church exactly as one that does not exist, and selects nothing', async () => {
    const userId = world.personas.secondChurchAdmin.userId ?? '';
    const before = await selectionsOf(userId);

    const foreign = await select(world.seeded.church.id);
    const unknown = await select(UNKNOWN_ID);

    expect(answerOf(foreign)).toEqual(denied(404, 'NOT_FOUND'));
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json()).toEqual(foreign.json());
    expect(before.sessions[0]?.churchId).toBe(world.seeded.secondChurch.id);
    expect(await selectionsOf(userId)).toEqual(before);
  });
});

describe('acting on a Ministry Invitation (#1976)', () => {
  let invitationId: string;

  beforeAll(async () => {
    const targets = await ministryInvitationRows.targets(world);
    invitationId = targets.ministryInvitationId;
  });
  beforeEach(async () => {
    await testDb.delete(securityLog);
  });

  const accept = (id: string) =>
    ask({
      as: 'member',
      url: `/redemption/ministry/${id}/accept`,
      body: { idempotencyKey: IDEMPOTENCY_KEY, reviewToken: 'forged' },
    });
  const decline = (id: string) =>
    ask({ as: 'member', url: `/redemption/ministry/${id}/decline` });
  const confirm = (id: string) =>
    ask({
      as: 'member',
      url: `/redemption/transfer/${id}/confirm`,
      body: {
        destinationChurchName: 'Igreja Semente',
        password: 'matrix-password-123',
        idempotencyKey: IDEMPOTENCY_KEY,
      },
    });

  it.each([
    ['accept', accept, 1],
    ['decline', decline, 1],
    // The transfer never logged a wrong login.
    ['confirm the transfer of', confirm, 0],
  ])('refuses to %s one addressed to somebody else, and keeps what it logged', async (_action, act, logged) => {
    const refused = await act(invitationId);

    expect(answerOf(refused)).toEqual(denied(403, 'FORBIDDEN'));
    expect(Object.keys(refused.json()).sort()).toEqual(['error', 'message']);
    expect(await testDb.select().from(securityLog)).toHaveLength(logged);
  });

  it.each([
    ['accept', accept],
    ['decline', decline],
    ['confirm the transfer of', confirm],
  ])('answers 404 INVITATION_UNAVAILABLE to %s one that does not exist', async (_action, act) => {
    const refused = await act(UNKNOWN_ID);

    expect(answerOf(refused)).toEqual(denied(404, 'INVITATION_UNAVAILABLE'));
  });

  it.each([
    ['accept', accept],
    ['decline', decline],
  ])('answers somebody else the same 404 to %s a revoked one', async (_action, act) => {
    await testDb
      .update(ministryInvitation)
      .set({ status: 'canceled' })
      .where(eq(ministryInvitation.id, invitationId));

    const refused = await act(invitationId);
    const unknown = await act(UNKNOWN_ID);

    expect(refused.statusCode).toBe(404);
    expect(refused.json()).toEqual(unknown.json());
  });
});

describe("raising or withdrawing a Swap request on somebody else's Assignment (#1976)", () => {
  const raise = (as: PersonaKey, id: string) =>
    ask({
      as,
      url: `/volunteer/assignments/${id}/swap-requests`,
      body: { note: 'I will be travelling that weekend.' },
    });
  const withdraw = (as: PersonaKey, id: string) =>
    ask({
      as,
      method: 'DELETE',
      url: `/volunteer/assignments/${id}/swap-requests/current`,
    });

  let foreignId: string;

  beforeAll(async () => {
    // The seed gives the second Church no Assignment: a cancelled copy, moved there.
    const [seeded] = await testDb.select().from(assignment).limit(1);
    if (!seeded) throw new Error('No seeded Assignment.');
    const { id: _id, ...place } = seeded;
    const [moved] = await testDb
      .insert(assignment)
      .values({
        ...place,
        churchId: world.seeded.secondChurch.id,
        status: 'cancelled',
      })
      .returning({ id: assignment.id });
    foreignId = moved?.id ?? '';
  });

  it.each([
    ['churchOwner', denied(404, 'NOT_FOUND')],
    ['leader', denied(404, 'NOT_FOUND')],
    ['volunteer', denied(404, 'NOT_FOUND')],
    ['churchAdmin', denied(403, 'FORBIDDEN')],
    ['member', denied(403, 'FORBIDDEN')],
  ] as const)("answers %s alike for another Church's Assignment and an unknown one", async (as, expected) => {
    for (const act of [raise, withdraw]) {
      const other = await act(as, foreignId);
      const unknown = await act(as, UNKNOWN_ID);

      expect(answerOf(other)).toEqual(expected);
      expect(unknown.statusCode).toBe(other.statusCode);
      expect(unknown.json()).toEqual(other.json());
    }
  });
});

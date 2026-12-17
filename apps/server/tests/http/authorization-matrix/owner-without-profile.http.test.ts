import { accessGrant } from '@church/db';
import { env } from '@church/env/server';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { denied, type RowGroup, routeUrl } from './matrix';
import { swapRequestsRows } from './rows/swap-requests.rows';
import { volunteerRows } from './rows/volunteers.rows';
import { buildMatrixWorld, type MatrixWorld } from './world';
import { testDb } from '@/tests/integration/repositories/setup';

/** Every operation that belongs to the Volunteer role (spec #1543). */
const OF_THE_VOLUNTEER = [
  'answerAvailabilityCheck',
  'getAssignmentDetail',
  'getAvailabilityCheck',
  'getMinistrySchedule',
  'getPublishedVolunteerSchedule',
  'getVolunteerDashboard',
  'listAvailabilityChecks',
  'raiseSwapRequest',
  'withdrawSwapRequest',
];

let world: MatrixWorld;

/** Sílvia, who serves nowhere, and Helena trade places: Owner and Admin. */
beforeAll(async () => {
  world = await buildMatrixWorld();
  const { churchOwner, churchAdmin } = world.personas;
  const makeRole = (userId: string | null, role: 'owner' | 'admin') =>
    testDb
      .update(accessGrant)
      .set({ role })
      .where(
        and(
          eq(accessGrant.churchId, world.seeded.church.id),
          eq(accessGrant.userId, userId ?? ''),
        ),
      );
  await makeRole(churchOwner.userId, 'admin');
  await makeRole(churchAdmin.userId, 'owner');
}, 300_000);

afterAll(() => world?.app.close());

interface AskInput {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  url: string;
  body?: unknown;
}

const askAsOwner = ({ method, url, body }: AskInput) =>
  world.app.inject({
    method,
    url,
    headers: {
      origin: env.CORS_ORIGIN,
      cookie: world.personas.churchAdmin.cookie ?? '',
    },
    ...(body === undefined ? {} : { payload: body as object }),
  });

/** The answers to the rows' own requests, about the same seeded targets. */
async function answersOf<Targets>(group: RowGroup<Targets>) {
  const targets = await group.targets(world);
  const answers: Record<string, ReturnType<typeof denied>> = {};
  for (const operation of group.operations) {
    const { operationId, method, route } = operation;
    if (!operationId || !OF_THE_VOLUNTEER.includes(operationId)) continue;
    const { params, body } = operation.request(targets);
    const url = routeUrl(route, params);
    const response = await askAsOwner({ method, url, body });
    const { error } = response.json();
    answers[operationId] = denied(response.statusCode, error);
  }
  return answers;
}

describe('an Owner who serves in no Ministry', () => {
  it('manages the Church', async () => {
    const people = await askAsOwner({ method: 'GET', url: '/api/v1/people/' });
    expect(people.statusCode).toBe(200);
  });

  it("gets a 403 on each of the Volunteer's nine operations, as an admin without a profile always did", async () => {
    const answers = {
      ...(await answersOf(volunteerRows)),
      ...(await answersOf(swapRequestsRows)),
    };
    expect(answers).toEqual(
      Object.fromEntries(
        OF_THE_VOLUNTEER.map((operation) => [
          operation,
          denied(403, 'FORBIDDEN'),
        ]),
      ),
    );
  });
});

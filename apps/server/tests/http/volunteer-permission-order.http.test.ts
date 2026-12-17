import { env } from '@church/env/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PersonaKey } from '@/tests/http/authorization-matrix/personas';
import {
  buildMatrixWorld,
  type MatrixWorld,
} from '@/tests/http/authorization-matrix/world';

/**
 * A caller who may not use a screen learns nothing about its input: the 403
 * comes before the input is validated.
 */
const BAD = 'not-a-uuid';
const ID = '22222222-2222-4222-8222-222222222222';

/** [operationId, method, url, body], each with an input that fails validation. */
const MALFORMED_OWN = [
  [
    'getPublishedVolunteerSchedule',
    'GET',
    '/volunteer/schedule?month=13',
    undefined,
  ],
  [
    'getMinistrySchedule',
    'GET',
    `/volunteer/ministries/${BAD}/schedule`,
    undefined,
  ],
  ['getAssignmentDetail', 'GET', `/volunteer/assignments/${BAD}`, undefined],
  [
    'listAvailabilityChecks',
    'GET',
    '/volunteer/availability-checks?state=x',
    undefined,
  ],
  [
    'getAvailabilityCheck',
    'GET',
    `/volunteer/availability-checks/${BAD}`,
    undefined,
  ],
  [
    'answerAvailabilityCheck',
    'PUT',
    `/volunteer/availability-checks/${ID}/answer`,
    { shiftIds: BAD },
  ],
  [
    'raiseSwapRequest',
    'POST',
    `/volunteer/assignments/${ID}/swap-requests`,
    { note: 1 },
  ],
  [
    'withdrawSwapRequest',
    'DELETE',
    `/volunteer/assignments/${BAD}/swap-requests/current`,
    undefined,
  ],
] as const;

const MALFORMED_DIRECTION = [
  'PATCH',
  `/admin/ministries/${BAD}/default-direction`,
  { defaultDirection: 'sideways' },
] as const;

interface CallInput {
  persona: PersonaKey;
  method: 'GET' | 'PUT' | 'POST' | 'DELETE' | 'PATCH';
  path: string;
  payload?: object;
}

let world: MatrixWorld;

async function call({ persona, method, path, payload }: CallInput) {
  const { cookie } = world.personas[persona];
  const response = await world.app.inject({
    method,
    url: `/api/v1${path}`,
    headers: { origin: env.CORS_ORIGIN, cookie: cookie ?? '' },
    payload,
  });
  return { status: response.statusCode, error: response.json().error };
}

const FORBIDDEN = { status: 403, error: 'FORBIDDEN' };
const INVALID = { status: 422, error: 'VALIDATION_ERROR' };

beforeAll(async () => {
  world = await buildMatrixWorld();
}, 300_000);

afterAll(async () => {
  await world?.app.close();
});

describe('malformed input', () => {
  describe.each(MALFORMED_OWN)('%s', (_operation, method, path, payload) => {
    it.each([
      'churchAdmin',
      'member',
    ] as const)('is 403 for a %s who does not serve', async (persona) => {
      const answer = await call({ persona, method, path, payload });
      expect(answer).toEqual(FORBIDDEN);
    });

    it.each([
      'volunteer',
      'leader',
    ] as const)('is told to a %s, who serves', async (persona) => {
      const answer = await call({ persona, method, path, payload });
      expect(answer).toEqual(INVALID);
    });
  });

  describe('setMinistryDefaultDirection', () => {
    const [method, path, payload] = MALFORMED_DIRECTION;

    it.each([
      'leader',
      'volunteer',
      'member',
    ] as const)('is 403 for a %s', async (persona) => {
      const answer = await call({ persona, method, path, payload });
      expect(answer).toEqual(FORBIDDEN);
    });

    it('is told to a Church admin', async () => {
      const persona = 'churchAdmin';
      const answer = await call({ persona, method, path, payload });
      expect(answer).toEqual(INVALID);
    });
  });
});

import { NotFoundError } from '@lunalabs/building-blocks';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { createFastify } from '@/main/fastify/setup';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { AuthBackendUnavailableError } from '@/modules/core/infrastructure/services/auth-backend-unavailable-error';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';

vi.mock('@/main/di/server-auth', () => ({
  auth: { api: { getSession: vi.fn() } },
}));

const lookup = vi.fn();
let app: FastifyTypedInstance;

beforeAll(async () => {
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
    sessionGateway: { lookup },
  });
  app.get('/signed-in/missing', async (request) => {
    request.userId = UserId.from('marta');
    throw new NotFoundError('Gone while it waited');
  });
  app.get('/signed-in/outage', async (request) => {
    request.userId = UserId.from('marta');
    throw new AuthBackendUnavailableError({ cause: new Error('down') });
  });
  app.get('/signed-in/database-down', async (request) => {
    request.userId = UserId.from('marta');
    throw Object.assign(new Error('connection refused'), {
      code: 'ECONNREFUSED',
    });
  });
  app.get('/anonymous/missing', async () => {
    throw new NotFoundError('Never there');
  });
  await app.ready();
});

afterAll(async () => app.close());

beforeEach(() => {
  lookup.mockReset();
});

const get = (url: string) =>
  app.inject({ method: 'GET', url, headers: { cookie: 'session=marta' } });

describe('a signed-in request that fails', () => {
  it('answers 401 when its session is gone now, as its account was deleted', async () => {
    lookup.mockResolvedValue(null);

    const response = await get('/signed-in/missing');

    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ error: 'UNAUTHORIZED' });
    expect(lookup).toHaveBeenCalledWith({
      headers: expect.any(Headers),
    });
  });

  it('keeps its own answer while the session stands', async () => {
    lookup.mockResolvedValue({ userId: 'marta', activeOrganizationId: null });

    const response = await get('/signed-in/missing');

    expect(response.statusCode).toBe(404);
  });

  it('keeps its own answer when the session cannot be looked up', async () => {
    lookup.mockRejectedValue(new Error('auth backend down'));

    const response = await get('/signed-in/missing');

    expect(response.statusCode).toBe(404);
  });

  it('does not ask an auth backend that is itself the failure', async () => {
    const response = await get('/signed-in/outage');

    expect(response.statusCode).toBe(503);
    expect(lookup).not.toHaveBeenCalled();
  });

  it('does not look up a session while the database is down', async () => {
    const response = await get('/signed-in/database-down');

    expect(response.statusCode).toBe(503);
    expect(lookup).not.toHaveBeenCalled();
  });
});

describe('an anonymous request that fails', () => {
  it('keeps its own answer, without a lookup', async () => {
    const response = await get('/anonymous/missing');

    expect(response.statusCode).toBe(404);
    expect(lookup).not.toHaveBeenCalled();
  });
});

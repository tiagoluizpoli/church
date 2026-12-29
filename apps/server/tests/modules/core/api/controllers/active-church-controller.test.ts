import { m } from '@church/i18n/messages';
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
import { ActiveChurchController } from '@/modules/core/api/controllers/active-church-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import { testSessionGateway } from '@/tests/test-support/session-gateway';

vi.mock('@/main/di/server-auth', () => ({
  auth: {
    api: {
      getSession: vi.fn(),
      setActiveOrganization: vi.fn(),
    },
  },
}));

const mockGetSession = vi.mocked(
  (await import('@/main/di/server-auth')).auth.api.getSession,
);
const mockSetActiveOrganization = vi.mocked(
  (await import('@/main/di/server-auth')).auth.api.setActiveOrganization,
);

const activeChurchResolver = { resolve: vi.fn() };
const selectionManager = {
  listSelectableChurches: vi.fn(),
  selectActiveChurch: vi.fn(),
  getChurchTimezone: vi.fn(),
};

let app: FastifyTypedInstance;

const CHURCH_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_CHURCH_ID = '22222222-2222-4222-8222-222222222222';

beforeAll(async () => {
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  const controller = new ActiveChurchController({
    sessionGateway: testSessionGateway(),
    activeChurchResolver: activeChurchResolver as never,
    selectionManager: selectionManager as never,
  });
  await app.register(
    async (instance) => {
      instance.register(controller.registerRoutes.bind(controller), {
        prefix: controller.prefix,
      });
    },
    { prefix: '/api/v1' },
  );
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

beforeEach(() => {
  vi.resetAllMocks();
});

describe('GET /api/v1/active-church/status', () => {
  it('returns 401 when there is no session', async () => {
    mockGetSession.mockResolvedValueOnce(null as never);

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/active-church/status',
    });

    expect(response.statusCode).toBe(401);
    expect(activeChurchResolver.resolve).not.toHaveBeenCalled();
  });

  it('surfaces "resolved" with the churchId and the Church Timezone', async () => {
    mockGetSession.mockResolvedValueOnce({
      user: { id: 'usr_1' },
      session: { activeOrganizationId: CHURCH_ID },
    } as never);
    activeChurchResolver.resolve.mockResolvedValueOnce({
      status: 'resolved',
      churchId: CHURCH_ID,
      volunteerId: null,
      autoSelected: false,
    });
    selectionManager.getChurchTimezone.mockResolvedValueOnce(
      'America/Sao_Paulo',
    );

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/active-church/status',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      status: 'resolved',
      churchId: CHURCH_ID,
      timezone: 'America/Sao_Paulo',
    });
    expect(selectionManager.getChurchTimezone).toHaveBeenCalledWith({
      churchId: CHURCH_ID,
    });
  });

  it('surfaces "selection_required" without a churchId', async () => {
    mockGetSession.mockResolvedValueOnce({
      user: { id: 'usr_1' },
      session: { activeOrganizationId: null },
    } as never);
    activeChurchResolver.resolve.mockResolvedValueOnce({
      status: 'selection_required',
    });

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/active-church/status',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'selection_required' });
    expect(selectionManager.getChurchTimezone).not.toHaveBeenCalled();
  });

  it('surfaces "no_membership"', async () => {
    mockGetSession.mockResolvedValueOnce({
      user: { id: 'usr_1' },
      session: { activeOrganizationId: null },
    } as never);
    activeChurchResolver.resolve.mockResolvedValueOnce({
      status: 'no_membership',
    });

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/active-church/status',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'no_membership' });
  });

  it('surfaces the former Church name when the resolution carries a removal notice, and clears the stale session organization', async () => {
    mockGetSession.mockResolvedValueOnce({
      user: { id: 'usr_1' },
      session: { activeOrganizationId: CHURCH_ID },
    } as never);
    activeChurchResolver.resolve.mockResolvedValueOnce({
      status: 'selection_required',
      membershipRemovedFrom: 'Former Home Church',
    });
    mockSetActiveOrganization.mockResolvedValueOnce(undefined as never);

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/active-church/status',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      status: 'selection_required',
      membershipRemovedFrom: 'Former Home Church',
    });
    expect(mockSetActiveOrganization).toHaveBeenCalledWith(
      expect.objectContaining({ body: { organizationId: null } }),
    );
  });

  it('persists a silent auto-select back onto the session', async () => {
    mockGetSession.mockResolvedValueOnce({
      user: { id: 'usr_1' },
      session: { activeOrganizationId: null },
    } as never);
    activeChurchResolver.resolve.mockResolvedValueOnce({
      status: 'resolved',
      churchId: CHURCH_ID,
      volunteerId: null,
      autoSelected: true,
    });
    selectionManager.getChurchTimezone.mockResolvedValueOnce('UTC');
    mockSetActiveOrganization.mockResolvedValueOnce(undefined as never);

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/active-church/status',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      status: 'resolved',
      churchId: CHURCH_ID,
      timezone: 'UTC',
    });
    expect(mockSetActiveOrganization).toHaveBeenCalledWith(
      expect.objectContaining({ body: { organizationId: CHURCH_ID } }),
    );
  });
});

describe('GET /api/v1/active-church/options', () => {
  it('returns 401 when there is no session', async () => {
    mockGetSession.mockResolvedValueOnce(null as never);

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/active-church/options',
    });

    expect(response.statusCode).toBe(401);
    expect(selectionManager.listSelectableChurches).not.toHaveBeenCalled();
  });

  it('lists the selectable Churches for the session user', async () => {
    mockGetSession.mockResolvedValueOnce({
      user: { id: 'usr_1' },
      session: { activeOrganizationId: null },
    } as never);
    selectionManager.listSelectableChurches.mockResolvedValueOnce([
      {
        churchId: CHURCH_ID,
        name: 'Igreja Central',
        timezone: 'America/Sao_Paulo',
        accessLevel: 'admin',
        isOwner: true,
        availableAreas: ['dashboard', 'scheduling'],
        logoUrl: 'https://files.test/logo.png',
        accentColor: '#0f766e',
        lastOpenedAt: new Date('2026-07-01T00:00:00.000Z'),
        locality: 'Centro, Campinas/SP',
      },
      {
        churchId: 'church-never-opened',
        name: 'Comunidade Esperança',
        timezone: 'UTC',
        accessLevel: 'member',
        isOwner: false,
        availableAreas: ['dashboard'],
        logoUrl: null,
        accentColor: null,
        lastOpenedAt: null,
        locality: null,
      },
    ]);

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/active-church/options',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      churches: [
        {
          churchId: CHURCH_ID,
          name: 'Igreja Central',
          timezone: 'America/Sao_Paulo',
          accessLevel: 'admin',
          isOwner: true,
          availableAreas: ['dashboard', 'scheduling'],
          logoUrl: 'https://files.test/logo.png',
          accentColor: '#0f766e',
          lastOpenedAt: '2026-07-01T00:00:00.000Z',
          locality: 'Centro, Campinas/SP',
        },
        {
          churchId: 'church-never-opened',
          name: 'Comunidade Esperança',
          timezone: 'UTC',
          accessLevel: 'member',
          isOwner: false,
          availableAreas: ['dashboard'],
          logoUrl: null,
          accentColor: null,
          lastOpenedAt: null,
          locality: null,
        },
      ],
    });
    expect(selectionManager.listSelectableChurches).toHaveBeenCalledWith({
      userId: 'usr_1',
    });
  });
});

describe('POST /api/v1/active-church/select', () => {
  it('returns 401 when there is no session', async () => {
    mockGetSession.mockResolvedValueOnce(null as never);

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/active-church/select',
      payload: { churchId: CHURCH_ID },
    });

    expect(response.statusCode).toBe(401);
    expect(selectionManager.selectActiveChurch).not.toHaveBeenCalled();
  });

  it('returns 404 when the caller has no Membership in the target Church (#1976)', async () => {
    mockGetSession.mockResolvedValueOnce({
      user: { id: 'usr_1' },
      session: { activeOrganizationId: null },
    } as never);
    selectionManager.selectActiveChurch.mockRejectedValueOnce(
      new NotFoundError('Church not found'),
    );

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/active-church/select',
      payload: { churchId: CHURCH_ID },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error).toBe('NOT_FOUND');
    expect(mockSetActiveOrganization).not.toHaveBeenCalled();
  });

  it('persists the selection onto the session and returns "resolved"', async () => {
    mockGetSession.mockResolvedValueOnce({
      user: { id: 'usr_1' },
      session: { activeOrganizationId: null },
    } as never);
    selectionManager.selectActiveChurch.mockResolvedValueOnce({
      status: 'resolved',
      churchId: CHURCH_ID,
      volunteerId: null,
      autoSelected: false,
    });
    selectionManager.getChurchTimezone.mockResolvedValueOnce(
      'America/Sao_Paulo',
    );
    mockSetActiveOrganization.mockResolvedValueOnce(undefined as never);

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/active-church/select',
      payload: { churchId: CHURCH_ID },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      status: 'resolved',
      churchId: CHURCH_ID,
      timezone: 'America/Sao_Paulo',
    });
    expect(selectionManager.getChurchTimezone).toHaveBeenCalledWith({
      churchId: CHURCH_ID,
    });
    expect(selectionManager.selectActiveChurch).toHaveBeenCalledWith({
      userId: 'usr_1',
      churchId: CHURCH_ID,
    });
    expect(mockSetActiveOrganization).toHaveBeenCalledWith(
      expect.objectContaining({ body: { organizationId: CHURCH_ID } }),
    );
  });

  it('returns the standard 500 without a resolved body when saving the selection onto the session fails', async () => {
    mockGetSession.mockResolvedValueOnce({
      user: { id: 'usr_1' },
      session: { activeOrganizationId: CHURCH_ID },
    } as never);
    selectionManager.selectActiveChurch.mockResolvedValueOnce({
      status: 'resolved',
      churchId: OTHER_CHURCH_ID,
      volunteerId: null,
      autoSelected: false,
    });
    selectionManager.getChurchTimezone.mockResolvedValueOnce('UTC');
    mockSetActiveOrganization.mockRejectedValueOnce(
      new Error('session store unavailable'),
    );

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/active-church/select',
      payload: { churchId: OTHER_CHURCH_ID },
    });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      error: 'INTERNAL_SERVER_ERROR',
      message: m.common_generic_error({}, { locale: testLocale.defaultLocale }),
      requestId: response.headers['x-request-id'],
    });
    expect(response.headers['x-request-id']).toMatch(/^[0-9a-f]{32}$/);
    expect(response.body).not.toContain('session store unavailable');
    expect(response.body).not.toContain(OTHER_CHURCH_ID);
  });
});

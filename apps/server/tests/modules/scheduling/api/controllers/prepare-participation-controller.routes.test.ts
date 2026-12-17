import { appConfig } from '@church/app-config';
import { m } from '@church/i18n/messages';
import { parseCalendarDay, parseInstant } from '@lunalabs/time';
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
import { IllegalStateTransitionError } from '@/modules/core/domain/errors/illegal-state-transition';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import { PrepareControllers } from '@/tests/test-support/prepare-controllers';
import { testSessionGateway } from '@/tests/test-support/session-gateway';

vi.mock('@/main/di/server-auth', () => ({
  auth: {
    api: {
      getSession: vi.fn(),
    },
  },
}));

const mockGetSession = vi.mocked(
  (await import('@/main/di/server-auth')).auth.api.getSession,
);

const participationManager = {
  getCycleParticipation: vi.fn(),
  listScheduleSummaries: vi.fn(),
};

const availabilityCheckManager = {
  askSchedule: vi.fn(),
  listCycleCheckStatuses: vi.fn(),
};

const activeChurchResolver = {
  resolve: vi.fn(),
};

const authorityGuard = {
  decideMinistryPermission: vi.fn(),
  decidePermissionAnywhere: vi.fn(),
};

const schedulingAuthority = {
  decideParticipationPermission: vi.fn(),
  decideShiftPermission: vi.fn(),
};

/** Each object decision's mock: Core's for a Ministry, Scheduling's for its own objects. */
const decisionMocks = {
  decideMinistryPermission: authorityGuard.decideMinistryPermission,
  ...schedulingAuthority,
};

let app: FastifyTypedInstance;

function createActiveChurchResolution() {
  return {
    status: 'resolved' as const,
    churchId: '11111111-1111-4111-8111-111111111111',
    volunteerId: '44444444-4444-4444-8444-444444444444',
    autoSelected: false,
  };
}

beforeAll(async () => {
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  const controller = new PrepareControllers({
    sessionGateway: testSessionGateway(),
    config: appConfig,
    prepareManager: participationManager as never,
    scheduleReadModel: participationManager as never,
    availabilityCheckManager: availabilityCheckManager as never,
    activeChurchResolver: activeChurchResolver as never,
    authorityGuard: authorityGuard as never,
    schedulingAuthority,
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
  mockGetSession.mockResolvedValue({
    user: { id: 'leader-user' },
    session: { activeOrganizationId: null },
  } as never);
  activeChurchResolver.resolve.mockResolvedValue(
    createActiveChurchResolution(),
  );
  authorityGuard.decideMinistryPermission.mockResolvedValue({ allowed: true });
  schedulingAuthority.decideParticipationPermission.mockResolvedValue({
    allowed: true,
  });
  schedulingAuthority.decideShiftPermission.mockResolvedValue({
    allowed: true,
  });
  authorityGuard.decidePermissionAnywhere.mockResolvedValue({ allowed: true });
});

const MINISTRY = '55555555-5555-5555-8555-555555555555';
const CYCLE = '77777777-7777-7777-8777-777777777777';
const PARTICIPATION = '22222222-2222-2222-8222-222222222222';
const BLOCK = '33333333-3333-3333-8333-333333333333';
const SHIFT = '66666666-6666-6666-8666-666666666666';

type ScopeDecision =
  | 'decideMinistryPermission'
  | 'decideParticipationPermission'
  | 'decideShiftPermission';

interface ScopedPrepareRoute {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  url: string;
  decision: ScopeDecision;
  payload?: Record<string, unknown>;
}

const scopedPrepareRoutes: ScopedPrepareRoute[] = [
  {
    method: 'GET',
    url: `/api/v1/prepare/cycles/${CYCLE}/participation?ministryId=${MINISTRY}`,
    decision: 'decideMinistryPermission',
  },
  {
    method: 'GET',
    url: `/api/v1/prepare/ministries/${MINISTRY}/cycles-summary`,
    decision: 'decideMinistryPermission',
  },
  {
    method: 'POST',
    url: `/api/v1/prepare/cycles/${CYCLE}/ask-availability`,
    decision: 'decideMinistryPermission',
    payload: { ministryId: MINISTRY },
  },
  {
    method: 'PUT',
    url: `/api/v1/prepare/participations/${PARTICIPATION}/event-time-blocks/${BLOCK}/preparation`,
    decision: 'decideParticipationPermission',
    payload: { serves: false },
  },
  {
    method: 'GET',
    url: `/api/v1/prepare/cycles/${CYCLE}/availability-status?ministryId=${MINISTRY}`,
    decision: 'decideMinistryPermission',
  },
];

function expectNoPrepareWork(): void {
  for (const operation of [
    ...Object.values(participationManager),
    ...Object.values(availabilityCheckManager),
  ]) {
    expect(operation).not.toHaveBeenCalled();
  }
}

const retiredPrepareRoutes: ScopedPrepareRoute[] = [
  {
    method: 'POST',
    url: `/api/v1/prepare/participations/${PARTICIPATION}/ask-availability`,
    decision: 'decideParticipationPermission',
  },
  {
    method: 'POST',
    url: `/api/v1/prepare/participations/${PARTICIPATION}/resend-availability`,
    decision: 'decideParticipationPermission',
  },
  {
    method: 'GET',
    url: `/api/v1/prepare/participations/${PARTICIPATION}/availability-status`,
    decision: 'decideParticipationPermission',
  },
  {
    method: 'PUT',
    url: `/api/v1/prepare/participations/${PARTICIPATION}/inclusions`,
    decision: 'decideParticipationPermission',
    payload: { eventTimeBlockIds: [] },
  },
  {
    method: 'POST',
    url: `/api/v1/prepare/participations/${PARTICIPATION}/event-time-blocks/${BLOCK}/shifts`,
    decision: 'decideParticipationPermission',
    payload: { strategy: { kind: 'equal-n', n: 2 } },
  },
  {
    method: 'PATCH',
    url: `/api/v1/prepare/shifts/${SHIFT}`,
    decision: 'decideShiftPermission',
    payload: { label: 'Renamed' },
  },
  {
    method: 'DELETE',
    url: `/api/v1/prepare/shifts/${SHIFT}`,
    decision: 'decideShiftPermission',
  },
  {
    method: 'PUT',
    url: `/api/v1/prepare/shifts/${SHIFT}/requirements`,
    decision: 'decideShiftPermission',
    payload: { sectorId: 'sector-1', roleId: 'role-1', peopleNeeded: 1 },
  },
];

describe('Retired Prepare writes', () => {
  it('omits the retired paths from OpenAPI', () => {
    const { paths } = app.swagger();
    expect(paths).toBeDefined();
    for (const route of retiredPrepareRoutes) {
      const path = route.url
        .replace(PARTICIPATION, '{participationId}')
        .replace(BLOCK, '{eventTimeBlockId}')
        .replace(SHIFT, '{shiftId}');
      expect(paths?.[path]).toBeUndefined();
    }
  });

  it.each(retiredPrepareRoutes)('$method $url is unregistered', async ({
    method,
    url,
    payload,
  }) => {
    const response = await app.inject({ method, url, payload });

    expect(response.statusCode).toBe(404);
    expectNoPrepareWork();
  });
});

describe('Prepare route refusals', () => {
  it.each(
    scopedPrepareRoutes,
  )('$method $url: missing and hidden objects share one 404', async ({
    method,
    url,
    decision,
    payload,
  }) => {
    decisionMocks[decision].mockResolvedValueOnce({
      allowed: false,
      reason: 'RESOURCE_NOT_FOUND',
    });
    const missing = await app.inject({ method, url, payload });
    decisionMocks[decision].mockResolvedValueOnce({
      allowed: false,
      reason: 'INSUFFICIENT_ACCESS_LEVEL',
    });
    const hidden = await app.inject({ method, url, payload });

    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual({
      error: 'NOT_FOUND',
      message: m.error_not_found(),
    });
    expect(hidden).toMatchObject({ statusCode: 404, body: missing.body });
    expectNoPrepareWork();
  });

  it.each(
    scopedPrepareRoutes,
  )('$method $url: 403 without the scheduling function', async ({
    method,
    url,
    decision,
    payload,
  }) => {
    decisionMocks[decision].mockResolvedValue({
      allowed: false,
      reason: 'INSUFFICIENT_ACCESS_LEVEL',
    });
    authorityGuard.decidePermissionAnywhere.mockResolvedValue({
      allowed: false,
      reason: 'INSUFFICIENT_ACCESS_LEVEL',
    });

    const response = await app.inject({ method, url, payload });

    expect(response.statusCode).toBe(403);
    expect(response.json().error).toBe('FORBIDDEN');
    expectNoPrepareWork();
  });
});

describe('Prepare participation routes', () => {
  it('documents the generic 404 refusal for every scope-protected route', () => {
    const document = app.swagger();
    if (!document.paths) {
      throw new Error('OpenAPI document must declare paths');
    }
    const { paths } = document;
    const scopeProtectedOperations = [
      paths['/api/v1/prepare/cycles/{cycleId}/participation']?.get,
      paths['/api/v1/prepare/ministries/{ministryId}/cycles-summary']?.get,
      paths['/api/v1/prepare/cycles/{cycleId}/ask-availability']?.post,
      paths['/api/v1/prepare/cycles/{cycleId}/availability-status']?.get,
    ];

    for (const operation of scopeProtectedOperations) {
      expect(operation?.responses?.['404']).toBeDefined();
    }
  });

  it('returns 401 for any route when there is no session', async () => {
    mockGetSession.mockResolvedValueOnce(null as never);

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/prepare/cycles/${CYCLE}/ask-availability`,
      payload: { ministryId: MINISTRY },
    });

    expect(response.statusCode).toBe(401);
    expect(availabilityCheckManager.askSchedule).not.toHaveBeenCalled();
  });

  it('POST /api/v1/prepare/cycles/:id/ask-availability returns 200', async () => {
    const result = {
      createdCheckCount: 4,
      notifiedVolunteerCount: 4,
      rolesWithoutHolders: [],
    };
    availabilityCheckManager.askSchedule.mockResolvedValue(result);

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/prepare/cycles/${CYCLE}/ask-availability`,
      payload: { ministryId: MINISTRY },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(result);
  });

  it('POST /api/v1/prepare/cycles/:id/ask-availability returns 409 for wrong state', async () => {
    availabilityCheckManager.askSchedule.mockRejectedValue(
      new IllegalStateTransitionError({
        from: 'availability_requested',
        to: 'ask',
      }),
    );

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/prepare/cycles/${CYCLE}/ask-availability`,
      payload: { ministryId: MINISTRY },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      error: 'ILLEGAL_STATE_TRANSITION',
      message: m.error_illegal_state_transition(),
    });
  });

  it('GET /api/v1/prepare/cycles/:id/availability-status returns 200', async () => {
    availabilityCheckManager.listCycleCheckStatuses.mockResolvedValue({
      asked: 2,
      confirmed: 1,
      remindable: 1,
      answerBy: parseCalendarDay({ value: '2026-08-20' }),
      remindAvailableAt: parseInstant({ value: '2026-08-04T10:00:00.000Z' }),
      counts: { pending: 1, available: 0, partial: 1, unavailable: 0 },
      nextCursor: null,
      statuses: [
        {
          volunteerId: 'vol-1',
          volunteerName: 'E2E Volunteer',
          state: 'confirmed',
          confirmedAt: parseInstant({ value: '2026-08-03T10:00:00.000Z' }),
          unavailableShiftCount: 3,
          shiftCount: 12,
        },
        {
          volunteerId: 'vol-2',
          volunteerName: 'Grace Hopper',
          state: 'pending',
          unavailableShiftCount: 0,
          shiftCount: 4,
        },
      ],
    });

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/prepare/cycles/11111111-1111-1111-8111-111111111111/availability-status?ministryId=22222222-2222-2222-8222-222222222222',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      asked: 2,
      confirmed: 1,
      remindable: 1,
      answerBy: '2026-08-20',
      remindAvailableAt: '2026-08-04T10:00:00.000Z',
      counts: { pending: 1, available: 0, partial: 1, unavailable: 0 },
      nextCursor: null,
      statuses: [
        {
          volunteerId: 'vol-1',
          volunteerName: 'E2E Volunteer',
          state: 'confirmed',
          confirmedAt: '2026-08-03T10:00:00.000Z',
          unavailableShiftCount: 3,
          shiftCount: 12,
        },
        {
          volunteerId: 'vol-2',
          volunteerName: 'Grace Hopper',
          state: 'pending',
          unavailableShiftCount: 0,
          shiftCount: 4,
        },
      ],
    });
  });

  it('GET /api/v1/prepare/ministries/:ministryId/cycles-summary returns 200 matching the DTO schema', async () => {
    participationManager.listScheduleSummaries.mockResolvedValue([
      {
        cycleId: '11111111-1111-1111-8111-111111111111',
        name: 'August',
        startDate: new Date('2026-08-01T00:00:00.000Z'),
        endDate: new Date('2026-08-31T00:00:00.000Z'),
        isPartOf: true,
        eventCount: 2,
        eventTimeBlockCount: 3,
        status: 'in_progress',
        availabilityRequestedForAll: false,
        availabilityRequestedForAny: false,
      },
    ]);

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/prepare/ministries/22222222-2222-2222-8222-222222222222/cycles-summary',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      cycles: [
        {
          cycleId: '11111111-1111-1111-8111-111111111111',
          name: 'August',
          startDate: '2026-08-01',
          endDate: '2026-08-31',
          isPartOf: true,
          eventCount: 2,
          eventTimeBlockCount: 3,
          status: 'in_progress',
          availabilityRequestedForAll: false,
          availabilityRequestedForAny: false,
        },
      ],
    });
    expect(participationManager.listScheduleSummaries).toHaveBeenCalledWith({
      churchId: '11111111-1111-4111-8111-111111111111',
      ministryId: '22222222-2222-2222-8222-222222222222',
    });
  });

  it('GET /api/v1/prepare/ministries/:ministryId/cycles-summary returns 403 for a non-leader of the ministry', async () => {
    authorityGuard.decideMinistryPermission.mockResolvedValue({
      allowed: false,
      reason: 'INSUFFICIENT_ACCESS_LEVEL',
    });
    authorityGuard.decidePermissionAnywhere.mockResolvedValue({
      allowed: false,
      reason: 'INSUFFICIENT_ACCESS_LEVEL',
    });

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/prepare/ministries/22222222-2222-2222-8222-222222222222/cycles-summary',
    });

    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({
      error: 'FORBIDDEN',
      message: m.error_forbidden(),
    });
    expect(participationManager.listScheduleSummaries).not.toHaveBeenCalled();
  });
});

const everyPrepareRoute: Pick<ScopedPrepareRoute, 'method' | 'url'>[] = [
  { method: 'GET', url: '/api/v1/prepare/schedules' },
  { method: 'GET', url: '/api/v1/prepare/insights' },
  { method: 'GET', url: `/api/v1/prepare/schedules/${MINISTRY}/${CYCLE}` },
  {
    method: 'GET',
    url: `/api/v1/prepare/cycles/${CYCLE}/participation?ministryId=${MINISTRY}`,
  },
  {
    method: 'GET',
    url: `/api/v1/prepare/cycles/${CYCLE}/ask-preview?ministryId=${MINISTRY}`,
  },
  {
    method: 'GET',
    url: `/api/v1/prepare/ministries/${MINISTRY}/cycles-summary`,
  },
  {
    method: 'PUT',
    url: `/api/v1/prepare/participations/${PARTICIPATION}/event-time-blocks/${BLOCK}/preparation`,
  },
  { method: 'POST', url: `/api/v1/prepare/cycles/${CYCLE}/ask-availability` },
  {
    method: 'PUT',
    url: `/api/v1/prepare/cycles/${CYCLE}/availability-deadline`,
  },
  {
    method: 'POST',
    url: `/api/v1/prepare/cycles/${CYCLE}/remind-availability`,
  },
  {
    method: 'GET',
    url: `/api/v1/prepare/cycles/${CYCLE}/availability-status?ministryId=${MINISTRY}`,
  },
];

describe('Prepare Active Church guard', () => {
  it('documents every Prepare route', () => {
    const { paths } = app.swagger();
    const prepareOperations = Object.entries(paths ?? {})
      .filter(([path]) => path.startsWith('/api/v1/prepare/'))
      .flatMap(([, operations]) => Object.keys(operations ?? {}));

    expect(prepareOperations).toHaveLength(everyPrepareRoute.length);
  });

  it.each(
    everyPrepareRoute,
  )('$method $url returns 401 without a session', async ({ method, url }) => {
    mockGetSession.mockResolvedValue(null as never);

    const response = await app.inject({ method, url, payload: {} });

    expect(response.statusCode).toBe(401);
    expect(activeChurchResolver.resolve).not.toHaveBeenCalled();
    expectNoPrepareWork();
  });

  it.each(
    everyPrepareRoute,
  )('$method $url returns 409 until an Active Church is chosen', async ({
    method,
    url,
  }) => {
    activeChurchResolver.resolve.mockResolvedValue({
      status: 'selection_required',
    });

    const response = await app.inject({ method, url, payload: {} });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      error: 'ACTIVE_CHURCH_SELECTION_REQUIRED',
      message: m.error_active_church_selection_required(),
    });
    for (const decision of [
      ...Object.values(authorityGuard),
      ...Object.values(schedulingAuthority),
    ]) {
      expect(decision).not.toHaveBeenCalled();
    }
    expectNoPrepareWork();
  });
});

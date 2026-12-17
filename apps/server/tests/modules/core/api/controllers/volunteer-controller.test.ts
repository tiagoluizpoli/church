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
import { inboxKinds } from '@/main/di/notification-kinds';
import { createFastify } from '@/main/fastify/setup';
import { VolunteerController } from '@/modules/core/api/controllers/volunteer-controller';
import { memberNotificationSchemas } from '@/modules/core/api/dtos/member-notification.dto';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import { IsolationBreachError } from '@/modules/core/domain/errors/isolation-breach-error';
import { VolunteerSchedulingController } from '@/modules/scheduling/api/controllers/volunteer-schedule-controller';
import { CheckAccessDeniedError } from '@/modules/scheduling/domain/errors/check-access-denied';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import {
  createRequestAuthorityGuard,
  servingActor,
} from '@/tests/test-support/request-authority';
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

const volunteerHomeManager = {
  getDashboard: vi.fn(),
};

const volunteerSchedulingManager = {
  getPublishedSchedule: vi.fn(),
  getMinistrySchedule: vi.fn(),
  listAvailabilityChecks: vi.fn(),
  getAvailabilityCheck: vi.fn(),
};

const activeChurchResolver = {
  resolve: vi.fn(),
};

let app: FastifyTypedInstance;

const CHURCH_ID = '11111111-1111-4111-8111-111111111111';
const VOLUNTEER_ID = '55555555-5555-4555-8555-555555555551';
const ACTOR = servingActor({
  churchId: ChurchId.from(CHURCH_ID),
  userId: UserId.from('volunteer-user'),
  volunteerId: VolunteerId.from(VOLUNTEER_ID),
});
const MINISTRY_ID = '66666666-6666-4666-8666-666666666661';
const CYCLE_ID = '99999999-9999-4999-8999-999999999999';

beforeAll(async () => {
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  // Core's Home first, then Scheduling's routes on the same prefix, as the app registers them.
  const controllers = [
    new VolunteerController({
      authorityGuard: createRequestAuthorityGuard(),
      sessionGateway: testSessionGateway(),
      memberNotifications: memberNotificationSchemas({ inboxKinds }),
      volunteerHomeManager: volunteerHomeManager as never,
      activeChurchResolver: activeChurchResolver as never,
    }),
    new VolunteerSchedulingController({
      sessionGateway: testSessionGateway(),
      volunteerManager: volunteerSchedulingManager as never,
      activeChurchResolver: activeChurchResolver as never,
    }),
  ];
  await app.register(
    async (instance) => {
      for (const controller of controllers) {
        instance.register(controller.registerRoutes.bind(controller), {
          prefix: controller.prefix,
        });
      }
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
    user: { id: 'volunteer-user' },
    session: { activeOrganizationId: null },
  } as never);
  activeChurchResolver.resolve.mockResolvedValue({
    status: 'resolved',
    churchId: CHURCH_ID,
    volunteerId: VOLUNTEER_ID,
    hasVolunteerMembership: true,
    actor: ACTOR,
    autoSelected: false,
  });
});

const CHECK_ID = '77777777-7777-4777-8777-777777777771';
const GENERIC_NOT_FOUND = { error: 'NOT_FOUND', message: m.error_not_found() };

const servingCollections = [
  { method: 'GET' as const, url: '/api/v1/volunteer/dashboard' },
  { method: 'GET' as const, url: '/api/v1/volunteer/availability-checks' },
];

describe('Volunteer route access', () => {
  it('retired GET /volunteer/assignments returns 404', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/volunteer/assignments',
    });
    expect(response.statusCode).toBe(404);
  });

  it.each([
    { method: 'PUT' as const, suffix: 'unavailable-shifts' },
    { method: 'POST' as const, suffix: 'confirm' },
  ])('retired $suffix operation returns 404', async ({ method, suffix }) => {
    const response = await app.inject({
      method,
      url: `/api/v1/volunteer/availability-checks/${CHECK_ID}/${suffix}`,
      payload: method === 'PUT' ? { shiftIds: [] } : undefined,
    });
    expect(response.statusCode).toBe(404);
  });

  it.each(
    servingCollections,
  )('$method $url returns 401 only when signed out', async ({
    method,
    url,
  }) => {
    mockGetSession.mockResolvedValueOnce(null as never);

    const response = await app.inject({ method, url });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({
      error: 'UNAUTHORIZED',
      message: 'Autenticação necessária.',
    });
    expect(activeChurchResolver.resolve).not.toHaveBeenCalled();
  });

  it.each(
    servingCollections,
  )('$method $url returns 403 for a leftover profile without an active Ministry Membership', async ({
    method,
    url,
  }) => {
    activeChurchResolver.resolve.mockResolvedValue({
      status: 'resolved',
      churchId: CHURCH_ID,
      volunteerId: VOLUNTEER_ID,
      hasVolunteerMembership: false,
      actor: { ...ACTOR, ministryMemberships: [] },
      autoSelected: false,
    });

    const response = await app.inject({ method, url });

    expect(response.statusCode).toBe(403);
    expect(response.json().error).toBe('FORBIDDEN');
    for (const operation of [
      ...Object.values(volunteerHomeManager),
      ...Object.values(volunteerSchedulingManager),
    ]) {
      expect(operation).not.toHaveBeenCalled();
    }
  });

  it.each([
    {
      name: 'GET check',
      method: 'GET' as const,
      url: `/api/v1/volunteer/availability-checks/${CHECK_ID}`,
      operation: volunteerSchedulingManager.getAvailabilityCheck,
      payload: undefined,
    },
  ])("$name returns the same 404 for a missing and another Volunteer's check", async ({
    method,
    url,
    operation,
    payload,
  }) => {
    operation.mockRejectedValueOnce(
      new NotFoundError(`Availability check not found: ${CHECK_ID}`),
    );
    const missing = await app.inject({ method, url, payload });
    operation.mockRejectedValueOnce(new CheckAccessDeniedError());
    const hidden = await app.inject({ method, url, payload });

    expect(missing.statusCode).toBe(404);
    expect(hidden.statusCode).toBe(404);
    expect(missing.json()).toEqual(GENERIC_NOT_FOUND);
    expect(hidden.json()).toEqual(GENERIC_NOT_FOUND);
    expect(operation).toHaveBeenCalledWith(
      expect.objectContaining({ checkId: CHECK_ID, volunteerId: VOLUNTEER_ID }),
    );
  });

  it('returns a serving Volunteer their own check', async () => {
    volunteerSchedulingManager.getAvailabilityCheck.mockResolvedValue({
      answerBy: null,
      readOnly: false,
      id: CHECK_ID,
      cycleId: 'cycle-1',
      cycleName: 'August',
      ministryId: MINISTRY_ID,
      ministryName: 'Kids',
      state: 'pending',
      confirmedAt: undefined,
      days: [],
      counts: { openDays: 0, pastDays: 0, publishedDays: 0, openShifts: 0 },
    });

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/volunteer/availability-checks/${CHECK_ID}`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().id).toBe(CHECK_ID);
  });

  it('returns the same 404 for a missing and a non-member Ministry schedule', async () => {
    const url = `/api/v1/volunteer/ministries/${MINISTRY_ID}/schedule?cycleId=${CYCLE_ID}`;
    volunteerSchedulingManager.getMinistrySchedule.mockRejectedValueOnce(
      new NotFoundError(`Ministry not found: ${MINISTRY_ID}`),
    );
    const missing = await app.inject({ method: 'GET', url });
    volunteerSchedulingManager.getMinistrySchedule.mockRejectedValueOnce(
      new IsolationBreachError(),
    );
    const hidden = await app.inject({ method: 'GET', url });

    expect(missing.statusCode).toBe(404);
    expect(hidden.statusCode).toBe(404);
    expect(missing.json()).toEqual(GENERIC_NOT_FOUND);
    expect(hidden.json()).toEqual(GENERIC_NOT_FOUND);
  });
});

describe('GET /api/v1/volunteer/ministries/:ministryId/schedule', () => {
  it('rejects a read without a cycleId', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/volunteer/ministries/${MINISTRY_ID}/schedule`,
    });

    expect(response.statusCode).toBe(422);
  });

  it('returns the Sector for occupied and open requirement rows', async () => {
    volunteerSchedulingManager.getMinistrySchedule.mockResolvedValue({
      ministryId: MINISTRY_ID,
      ministryName: 'Kids',
      cycleId: CYCLE_ID,
      cycleName: 'Outubro 2026',
      published: true,
      counts: { yourShifts: 0, events: 1, openPlaces: 1, people: 1 },
      options: { dates: [], sectors: [] },
      events: [
        {
          eventId: 'event-1',
          title: 'Sunday',
          start: '2026-07-06T09:00:00.000Z',
          end: '2026-07-06T11:00:00.000Z',
          cancelled: false,
          assignmentCount: 1,
          rows: [
            {
              shiftId: 'shift-1',
              sectorId: 'sector-1',
              shiftLabel: 'Morning',
              shiftStart: '2026-07-06T09:00:00.000Z',
              shiftEnd: '2026-07-06T10:00:00.000Z',
              sectorName: 'Babies Room',
              roleName: 'Teacher',
              cancelled: false,
              volunteerDisplayName: 'Alice T.',
              isYou: false,
            },
            {
              shiftId: 'shift-1',
              sectorId: 'sector-1',
              shiftLabel: 'Morning',
              shiftStart: '2026-07-06T09:00:00.000Z',
              shiftEnd: '2026-07-06T10:00:00.000Z',
              sectorName: 'Kids Room',
              roleName: 'Teacher',
              cancelled: false,
              isYou: false,
            },
          ],
        },
      ],
    });

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/volunteer/ministries/${MINISTRY_ID}/schedule?cycleId=${CYCLE_ID}`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().events[0].rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sectorName: 'Babies Room',
          roleName: 'Teacher',
        }),
        expect.objectContaining({
          sectorName: 'Kids Room',
          roleName: 'Teacher',
        }),
      ]),
    );
    for (const row of response.json().events[0].rows) {
      expect(row).not.toHaveProperty('confirmationState');
    }
    expect(volunteerSchedulingManager.getMinistrySchedule).toHaveBeenCalledWith(
      expect.objectContaining({ cycleId: CYCLE_ID }),
    );
  });

  it('passes the full schedule filters through, and refuses a malformed one', async () => {
    volunteerSchedulingManager.getMinistrySchedule.mockResolvedValue({
      ministryId: MINISTRY_ID,
      ministryName: 'Kids',
      cycleId: CYCLE_ID,
      cycleName: 'Outubro 2026',
      published: true,
      counts: { yourShifts: 0, events: 0, openPlaces: 0, people: 0 },
      options: { dates: [], sectors: [] },
      events: [],
    });
    const eventId = '77777777-7777-4777-8777-777777777771';
    const sectorId = '77777777-7777-4777-8777-777777777772';

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/volunteer/ministries/${MINISTRY_ID}/schedule?cycleId=${CYCLE_ID}&eventId=${eventId}&sectorId=${sectorId}&mine=true&search=%20Ana%20`,
    });

    expect(response.statusCode).toBe(200);
    expect(volunteerSchedulingManager.getMinistrySchedule).toHaveBeenCalledWith(
      expect.objectContaining({
        filters: { eventId, sectorId, mine: true, search: 'Ana' },
      }),
    );
    const malformed = await app.inject({
      method: 'GET',
      url: `/api/v1/volunteer/ministries/${MINISTRY_ID}/schedule?cycleId=${CYCLE_ID}&eventId=not-an-id`,
    });
    expect(malformed.statusCode).toBe(422);
  });
});

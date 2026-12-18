import { appConfig } from '@church/app-config';
import { m } from '@church/i18n/messages';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createFastify } from '@/main/fastify/setup';
import { MinistryController } from '@/modules/core/api/controllers/ministry-controller';
import { MinistryRoleController } from '@/modules/core/api/controllers/ministry-role-controller';
import { PeopleController } from '@/modules/core/api/controllers/people-controller';
import { SectorController } from '@/modules/core/api/controllers/sector-controller';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import { EventGroupController } from '@/modules/scheduling/api/controllers/event-group-controller';
import { ScheduleExportController } from '@/modules/scheduling/api/controllers/schedule-export-controller';
import { SwapRequestController } from '@/modules/scheduling/api/controllers/swap-request-controller';
import { UsualSetupController } from '@/modules/scheduling/api/controllers/usual-setup-controller';
import { VolunteerSchedulingController } from '@/modules/scheduling/api/controllers/volunteer-schedule-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import { PrepareControllers } from '@/tests/test-support/prepare-controllers';
import {
  createRequestAuthorityGuard,
  servingActor,
} from '@/tests/test-support/request-authority';
import { testSessionGateway } from '@/tests/test-support/session-gateway';

vi.mock('@/main/di/server-auth', () => ({
  auth: {
    api: {
      getSession: vi.fn().mockResolvedValue({
        user: { id: 'user-1' },
        session: { activeOrganizationId: null },
      }),
    },
  },
}));

const VOLUNTEER_ID = '33333333-3333-4333-8333-333333333333';
const CHURCH_ID = '11111111-1111-4111-8111-111111111111';
const ID = '22222222-2222-4222-8222-222222222222';
const BAD = 'not-a-uuid';
/** Well-formed 8-4-4-4-12 hex ids that are not RFC 9562 UUIDs. */
const NON_RFC_IDS = [
  ['wrong version digit', '22222222-2222-0222-8222-222222222222'],
  ['wrong variant digit', '22222222-2222-4222-c222-222222222222'],
] as const;
const UNPROCESSABLE = 422;

const activeChurchResolver = {
  resolve: vi.fn().mockResolvedValue({
    status: 'resolved',
    churchId: CHURCH_ID,
    volunteerId: VOLUNTEER_ID,
    actor: servingActor({
      churchId: ChurchId.from(CHURCH_ID),
      userId: UserId.from('user-1'),
      volunteerId: VolunteerId.from(VOLUNTEER_ID),
    }),
    autoSelected: false,
  }),
};
// Managers are empty on purpose: a malformed id must be refused before any
// manager or guard runs, so reaching one would surface as a 500 TypeError.
const none = {} as never;
const deps = {
  activeChurchResolver: activeChurchResolver as never,
  authorityGuard: none,
  schedulingAuthority: none,
};

/** [family, method, url, the malformed field]. */
const ROUTES = [
  ['ministry', 'GET', `/ministries/${BAD}`, 'ministryId'],
  ['ministry', 'PATCH', `/ministries/${BAD}`, 'ministryId'],
  ['ministry', 'POST', `/ministries/${BAD}/archive`, 'ministryId'],
  ['ministry', 'POST', `/ministries/${BAD}/invitations`, 'ministryId'],
  [
    'ministry',
    'POST',
    `/ministries/${ID}/invitations/${BAD}/resend`,
    'invitationId',
  ],
  [
    'ministry',
    'POST',
    `/ministries/${ID}/invitations/${BAD}/revoke`,
    'invitationId',
  ],
  ['ministry-role', 'GET', `/ministries/${BAD}/roles`, 'ministryId'],
  ['ministry-role', 'POST', `/ministries/${BAD}/roles`, 'ministryId'],
  ['ministry-role', 'PATCH', `/ministries/${ID}/roles/${BAD}`, 'roleId'],
  ['ministry-role', 'POST', `/ministries/${ID}/roles/${BAD}/archive`, 'roleId'],
  ['sector', 'GET', `/ministries/${BAD}/sectors`, 'ministryId'],
  ['sector', 'POST', `/ministries/${BAD}/sectors`, 'ministryId'],
  ['sector', 'PATCH', `/ministries/${ID}/sectors/${BAD}`, 'sectorId'],
  ['sector', 'POST', `/ministries/${ID}/sectors/${BAD}/archive`, 'sectorId'],
  ['usual-setup', 'GET', `/ministries/${BAD}/usual-setup`, 'ministryId'],
  [
    'usual-setup',
    'PUT',
    `/ministries/${ID}/usual-setup/${BAD}`,
    'sourceTemplateTimeBlockId',
  ],
  [
    'prepare',
    'GET',
    `/prepare/cycles/${BAD}/participation?ministryId=${ID}`,
    'cycleId',
  ],
  [
    'prepare',
    'GET',
    `/prepare/cycles/${ID}/participation?ministryId=${BAD}`,
    'ministryId',
  ],
  [
    'prepare',
    'GET',
    `/prepare/cycles/${BAD}/ask-preview?ministryId=${ID}`,
    'cycleId',
  ],
  [
    'prepare',
    'GET',
    `/prepare/cycles/${ID}/ask-preview?ministryId=${BAD}`,
    'ministryId',
  ],
  ['prepare', 'GET', `/prepare/ministries/${BAD}/cycles-summary`, 'ministryId'],
  [
    'prepare',
    'PUT',
    `/prepare/participations/${BAD}/event-time-blocks/${ID}/preparation`,
    'participationId',
  ],
  [
    'prepare',
    'PUT',
    `/prepare/participations/${ID}/event-time-blocks/${BAD}/preparation`,
    'eventTimeBlockId',
  ],
  ['prepare', 'POST', `/prepare/cycles/${BAD}/ask-availability`, 'cycleId'],
  ['prepare', 'PUT', `/prepare/cycles/${BAD}/availability-deadline`, 'cycleId'],
  ['prepare', 'POST', `/prepare/cycles/${BAD}/remind-availability`, 'cycleId'],
  [
    'prepare',
    'GET',
    `/prepare/cycles/${BAD}/availability-status?ministryId=${ID}`,
    'cycleId',
  ],
  [
    'prepare',
    'GET',
    `/prepare/cycles/${ID}/availability-status?ministryId=${BAD}`,
    'ministryId',
  ],
  [
    'swap-request',
    'POST',
    `/volunteer/assignments/${BAD}/swap-requests`,
    'assignmentId',
  ],
  [
    'swap-request',
    'DELETE',
    `/volunteer/assignments/${BAD}/swap-requests/current`,
    'assignmentId',
  ],
  ['volunteer', 'GET', `/volunteer/assignments/${BAD}`, 'assignmentId'],
  [
    'volunteer',
    'GET',
    `/volunteer/ministries/${BAD}/schedule?cycleId=${ID}`,
    'ministryId',
  ],
  ['volunteer', 'GET', `/volunteer/availability-checks/${BAD}`, 'checkId'],
  [
    'volunteer',
    'PUT',
    `/volunteer/availability-checks/${BAD}/answer`,
    'checkId',
  ],
  [
    'people',
    'DELETE',
    `/people/user-1/ministry-memberships/${BAD}`,
    'membershipId',
  ],
  [
    'people',
    'DELETE',
    `/people/user-1/ownership-transfer/${BAD}`,
    'transferId',
  ],
  ['event-group', 'GET', `/ministries/${BAD}/event-groups`, 'ministryId'],
  ['event-group', 'PUT', `/ministries/${BAD}/event-groups`, 'ministryId'],
] as const;

/**
 * Routes that once declared their 422 as `{ error, message }`, which dropped
 * the issues: each gets a valid body, leaving the id as the only issue.
 */
const VALID_BODY_ROUTES = [
  [
    'people',
    'PUT',
    `/people/user-1/ministry-memberships/${BAD}/roles`,
    { roleIds: [] },
    'membershipId',
  ],
  [
    'people',
    'PATCH',
    `/people/user-1/ministry-memberships/${BAD}/access`,
    { accessLevel: 'volunteer' },
    'membershipId',
  ],
  [
    'schedule-export',
    'GET',
    `/export/ministries/${BAD}/cycles/${ID}/data`,
    undefined,
    'ministryId',
  ],
  [
    'schedule-export',
    'GET',
    `/export/ministries/${ID}/cycles/${BAD}/data`,
    undefined,
    'cycleId',
  ],
  [
    'schedule-export',
    'GET',
    `/export/ministries/${BAD}/cycles/${ID}/file?format=pdf`,
    undefined,
    'ministryId',
  ],
  [
    'schedule-export',
    'GET',
    `/export/ministries/${ID}/cycles/${BAD}/file?format=pdf`,
    undefined,
    'cycleId',
  ],
  [
    'schedule-export',
    'GET',
    `/export/ministries/${BAD}/cycles/${ID}/preview?format=pdf`,
    undefined,
    'ministryId',
  ],
  [
    'schedule-export',
    'GET',
    `/export/ministries/${ID}/cycles/${BAD}/preview?format=pdf`,
    undefined,
    'cycleId',
  ],
] as const;

/** Every route above again, with each non-RFC id in place of the malformed one. */
const NON_RFC_ROUTES = NON_RFC_IDS.flatMap(([kind, id]) =>
  ROUTES.map(
    ([family, method, url, field]) =>
      [family, kind, method, url.replace(BAD, id), field] as const,
  ),
);
const NON_RFC_VALID_BODY_ROUTES = NON_RFC_IDS.flatMap(([kind, id]) =>
  VALID_BODY_ROUTES.map(
    ([family, method, url, payload, field]) =>
      [family, kind, method, url.replace(BAD, id), payload, field] as const,
  ),
);

interface ValidationIssue {
  instancePath: string;
}

let app: FastifyTypedInstance;

beforeAll(async () => {
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  const controllers = [
    new MinistryController({
      sessionGateway: testSessionGateway(),
      ...deps,
      config: appConfig,
      ministryManager: none,
      ministryInvitationManager: none,
    }),
    new MinistryRoleController({
      sessionGateway: testSessionGateway(),
      ...deps,
      ministryRoleManager: none,
    }),
    new SectorController({
      sessionGateway: testSessionGateway(),
      ...deps,
      ministryManager: none,
      sectorManager: none,
    }),
    new UsualSetupController({
      sessionGateway: testSessionGateway(),
      ...deps,
      ministryManager: none,
      usualSetupManager: none,
    }),
    new PrepareControllers({
      sessionGateway: testSessionGateway(),
      ...deps,
      config: appConfig,
      prepareManager: none,
      scheduleReadModel: none,
      availabilityCheckManager: none,
    }),
    new SwapRequestController({
      sessionGateway: testSessionGateway(),
      ...deps,
      // These routes ask who serves before they read the input.
      authorityGuard: createRequestAuthorityGuard(),
      swapRequestManager: none,
    }),
    new VolunteerSchedulingController({
      sessionGateway: testSessionGateway(),
      ...deps,
      // These routes ask who serves before they read the input.
      authorityGuard: createRequestAuthorityGuard(),
      volunteerManager: none,
    }),
    new PeopleController({
      sessionGateway: testSessionGateway(),
      ...deps,
      config: appConfig,
      peopleListManager: none,
      churchAccessManager: none,
      ownershipTransferManager: none,
      ministryMembershipManager: none,
    }),
    new EventGroupController({
      sessionGateway: testSessionGateway(),
      ...deps,
      eventGroupManager: none,
    }),
    new ScheduleExportController({
      sessionGateway: testSessionGateway(),
      ...deps,
      scheduleExportReader: none,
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

describe('malformed ids', () => {
  it.each(
    ROUTES,
  )('%s: %s %s answers the validation error', async (_family, method, url, field) => {
    const response = await app.inject({
      method,
      url: `/api/v1${url}`,
      payload: {} as never,
    });

    expect(response.statusCode).toBe(UNPROCESSABLE);
    const body = response.json();
    expect(body).toMatchObject({
      error: 'VALIDATION_ERROR',
      message: m.common_validation_error(
        {},
        { locale: testLocale.defaultLocale },
      ),
    });
    expect(
      (body.issues as ValidationIssue[]).map((issue) => issue.instancePath),
    ).toContain(`/${field}`);
  });

  it.each(
    VALID_BODY_ROUTES,
  )('%s: %s %s answers the validation error', async (_family, method, url, payload, field) => {
    const response = await app.inject({
      method,
      url: `/api/v1${url}`,
      payload,
    });

    expect(response.statusCode).toBe(UNPROCESSABLE);
    expect(response.json()).toEqual({
      error: 'VALIDATION_ERROR',
      message: m.common_validation_error(
        {},
        { locale: testLocale.defaultLocale },
      ),
      issues: [expect.objectContaining({ instancePath: `/${field}` })],
    });
  });

  it.each(
    NON_RFC_ROUTES,
  )('%s: a %s id on %s %s answers the validation error', async (_family, _kind, method, url, field) => {
    const response = await app.inject({
      method,
      url: `/api/v1${url}`,
      payload: {} as never,
    });

    expect(response.statusCode).toBe(UNPROCESSABLE);
    const body = response.json();
    expect(body).toMatchObject({
      error: 'VALIDATION_ERROR',
      message: m.common_validation_error(
        {},
        { locale: testLocale.defaultLocale },
      ),
    });
    expect(
      (body.issues as ValidationIssue[]).map((issue) => issue.instancePath),
    ).toContain(`/${field}`);
  });

  it.each(
    NON_RFC_VALID_BODY_ROUTES,
  )('%s: a %s id on %s %s answers the validation error', async (_family, _kind, method, url, payload, field) => {
    const response = await app.inject({
      method,
      url: `/api/v1${url}`,
      payload,
    });

    expect(response.statusCode).toBe(UNPROCESSABLE);
    expect(response.json()).toEqual({
      error: 'VALIDATION_ERROR',
      message: m.common_validation_error(
        {},
        { locale: testLocale.defaultLocale },
      ),
      issues: [expect.objectContaining({ instancePath: `/${field}` })],
    });
  });
});

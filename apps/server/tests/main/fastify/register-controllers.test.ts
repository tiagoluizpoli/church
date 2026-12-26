import { appConfig, withAllParkedOn } from '@church/app-config';
import { m } from '@church/i18n/messages';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCompositionRoot } from '@/main/di/composition-root';
import { registerControllers } from '@/main/fastify/register-controllers';
import { createFastify } from '@/main/fastify/setup';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';

type OpenApiOperation = {
  operationId?: string;
  description?: string;
  responses?: Record<string, unknown>;
};

type OperationQuery = { operationId: string };
type ErrorCodesQuery = OperationQuery & { status: string };

let app: FastifyTypedInstance;

beforeAll(async () => {
  // As the OpenAPI export builds it: parked routes stay in the contract.
  const root = createCompositionRoot({ config: withAllParkedOn(appConfig) });
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  await app.register(
    async (instance) =>
      registerControllers({ app: instance, controllers: root.controllers }),
    { prefix: '/api/v1' },
  );
  await app.ready();
});

afterAll(async () => app.close());

function operation({ operationId }: OperationQuery): OpenApiOperation {
  const paths = app.swagger().paths as Record<
    string,
    Record<string, OpenApiOperation>
  >;
  for (const item of Object.values(paths)) {
    for (const candidate of Object.values(item)) {
      if (candidate.operationId === operationId) return candidate;
    }
  }
  throw new Error(`No operation ${operationId}`);
}

function declaredErrorCodes({
  operationId,
  status,
}: ErrorCodesQuery): string[] | undefined {
  const response = operation({ operationId }).responses?.[status] as {
    content: {
      'application/json': {
        schema: { properties: { error: { enum?: string[] } } };
      };
    };
  };
  return response.content['application/json'].schema.properties.error.enum;
}

function declaredStatuses({ operationId }: OperationQuery): string[] {
  return Object.keys(operation({ operationId }).responses ?? {}).sort();
}

describe('parked routes in the document (#1976)', () => {
  it('say they answer 404 until their switch is turned on', async () => {
    const root = createCompositionRoot({ config: appConfig });
    const shipped = await createFastify({
      locale: testLocale,
      errorReporter: testErrorReporter,
    });
    await shipped.register(
      async (instance) =>
        registerControllers({ app: instance, controllers: root.controllers }),
      { prefix: '/api/v1' },
    );
    await shipped.ready();
    const operationsOf = (built: FastifyTypedInstance) =>
      Object.values(built.swagger().paths ?? {}).flatMap(
        (item) => Object.values(item) as OpenApiOperation[],
      );
    const served = new Set(
      operationsOf(shipped).map(({ operationId }) => operationId),
    );
    await shipped.close();

    const parked = operationsOf(app).filter(
      ({ operationId }) => !served.has(operationId),
    );

    expect(parked.map(({ operationId }) => operationId)).toContain(
      'getCycleAuditLog',
    );
    for (const { description } of parked) {
      expect(description).toMatch(
        /Parked: answers 404 until `appConfig\.parked\.\w+` is turned on\./,
      );
    }
  });
});

const ID = '11111111-1111-4111-8111-111111111111';

describe('the Active Church hook refusal body', () => {
  // A declared response schema serializes the body: it must stay exactly
  // the `{ error, message }` the hook sends.
  it.each([
    ['GET', '/api/v1/volunteer/dashboard'],
    ['GET', '/api/v1/volunteer/schedule'],
    ['POST', `/api/v1/volunteer/assignments/${ID}/swap-requests`],
    ['DELETE', `/api/v1/volunteer/assignments/${ID}/swap-requests/current`],
    ['GET', `/api/v1/ministries/${ID}/swap-requests`],
    ['POST', `/api/v1/ministries/${ID}/swap-requests/${ID}/keep`],
    ['GET', `/api/v1/assign/cycles/${ID}/builder`],
    ['DELETE', `/api/v1/assign/assignments/${ID}`],
    ['GET', '/api/v1/people/'],
    ['GET', '/api/v1/admin/setup-progress'],
    ['DELETE', `/api/v1/admin/cycles/${ID}`],
    ['DELETE', `/api/v1/admin/event-templates/${ID}`],
    ['GET', '/api/v1/notifications'],
  ] as const)('%s %s answers 401 without a session', async (method, url) => {
    const response = await app.inject({ method, url });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({
      error: 'UNAUTHORIZED',
      message: m.error_unauthorized({}, { locale: testLocale.defaultLocale }),
    });
  });
});

describe('declared response statuses (#1226)', () => {
  // The Active Church hook answers 401 without a session, 403 without a
  // Church Membership (or, where a Volunteer profile is required, without
  // one) and 409 until a Church is chosen; the validator answers 422 on every
  // route with params, a query or a body.
  it.each([
    ['getVolunteerDashboard', ['200', '401', '403', '409', '503']],
    ['getAssignmentDetail', ['200', '401', '403', '404', '409', '422', '503']],
    ['getMinistrySchedule', ['200', '401', '403', '404', '409', '422', '503']],
    ['listAvailabilityChecks', ['200', '401', '403', '409', '422', '503']],
    ['getAvailabilityCheck', ['200', '401', '403', '404', '409', '422', '503']],
    [
      'answerAvailabilityCheck',
      ['200', '401', '403', '404', '409', '422', '503'],
    ],
    [
      'getPublishedVolunteerSchedule',
      ['200', '401', '403', '409', '422', '503'],
    ],
    [
      'raiseSwapRequest',
      ['201', '400', '401', '403', '404', '409', '422', '503'],
    ],
    ['withdrawSwapRequest', ['204', '401', '403', '404', '409', '422', '503']],
    [
      'listMinistrySwapRequests',
      ['200', '401', '403', '404', '409', '422', '503'],
    ],
    ['keepSwapRequest', ['200', '401', '403', '404', '409', '422', '503']],
    ['undoSwapRequest', ['204', '401', '403', '404', '409', '422', '503']],
    ['getCycleBuilderData', ['200', '401', '403', '404', '409', '422', '503']],
    ['getCycleAuditLog', ['200', '401', '403', '404', '409', '422', '503']],
    [
      'getAssignmentProposal',
      ['200', '401', '403', '404', '409', '422', '503'],
    ],
    [
      'applyAssignmentProposal',
      ['200', '401', '403', '404', '409', '422', '503'],
    ],
    ['publishCycle', ['200', '401', '403', '404', '409', '422', '503']],
    ['sendScheduleUpdates', ['200', '401', '403', '404', '409', '422', '503']],
    [
      'listEligibleVolunteers',
      ['200', '401', '403', '404', '409', '422', '503'],
    ],
    [
      'createParticipationAssignment',
      ['201', '401', '403', '404', '409', '422', '503'],
    ],
    [
      'deleteParticipationAssignment',
      ['204', '401', '403', '404', '409', '422', '503'],
    ],
    [
      'moveParticipationAssignment',
      ['200', '401', '403', '404', '409', '422', '503'],
    ],
    [
      'reassignParticipationAssignment',
      ['200', '401', '403', '404', '409', '422', '503'],
    ],
    [
      'getParticipationCompletion',
      ['200', '401', '403', '404', '409', '422', '503'],
    ],
  ])('%s declares the refusals its hook and the validator send', (operationId, statuses) => {
    expect(declaredStatuses({ operationId })).toEqual(statuses);
  });

  it('listPeople declares no 404: a caller without People scope gets 403', () => {
    expect(declaredStatuses({ operationId: 'listPeople' })).toEqual([
      '200',
      '401',
      '403',
      '409',
      '422',
      '503',
    ]);
  });

  // The hook sends 409 until an Active Church is chosen and the querystring
  // refuses a bad cursor or page size with 422 (notification-controller tests).
  it('getNotifications keeps the 409 and 422 it sends', () => {
    expect(declaredStatuses({ operationId: 'getNotifications' })).toEqual([
      '200',
      '401',
      '403',
      '409',
      '422',
      '503',
    ]);
  });

  // A missing or foreign item answers 404; deleteCycle refuses an Open or Past
  // Cycle with 409, and the hook refuses either until a Church is chosen.
  it.each([
    'deleteCycle',
    'deleteEventTemplate',
  ])('%s declares its 204, 404 and 409 like every other delete', (operationId) => {
    expect(declaredStatuses({ operationId })).toEqual([
      '204',
      '401',
      '403',
      '404',
      '409',
      '422',
      '503',
    ]);
  });
});

describe('declared 409 error codes', () => {
  // The Active Church hook answers 409 ACTIVE_CHURCH_SELECTION_REQUIRED before
  // any handler runs; a 409 schema that refuses that code turns it into a 500.
  it.each([
    'answerAvailabilityCheck',
    'mintAdminInvitation',
    'mintMinistryInvitation',
  ])('%s admits the hook’s selection-required refusal', (operationId) => {
    expect(declaredErrorCodes({ operationId, status: '409' })).toContain(
      'ACTIVE_CHURCH_SELECTION_REQUIRED',
    );
  });
});

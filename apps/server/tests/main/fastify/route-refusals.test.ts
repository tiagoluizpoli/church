import { appConfig, withAllParkedOn } from '@church/app-config';
import { m } from '@church/i18n/messages';
import type { LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ChurchId, UserId, VolunteerId } from '@/domain/branded-ids';
import type { ActiveChurchResolution } from '@/domain/contracts/application/active-church-resolver';
import { createCompositionRoot } from '@/main/di/composition-root';
import { registerControllers } from '@/main/fastify/register-controllers';
import { createFastify } from '@/main/fastify/setup';
import type { FastifyTypedInstance } from '@/main/fastify/types';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';

// Every route, swept at the three refusals sent before a handler runs: the
// Origin check (onRequest), the Active Church hook (preValidation) and the
// request validator. Each must answer its own body, never a 500.

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

type Operation = {
  method: Method;
  path: string;
  operationId: string;
  /** A path parameter is an id, so a non-UUID fails validation. */
  takesPathId: boolean;
};

type OpenApiOperation = {
  operationId?: string;
  parameters?: { in: string; schema: { format?: string } }[];
};

type InjectInput = { operation: Operation; idValue: string };

const ID = '11111111-1111-4111-8111-111111111111';
const locale = testLocale.defaultLocale;

let resolution: ActiveChurchResolution;
let app: FastifyTypedInstance;

const RESOLVED: ActiveChurchResolution = {
  status: 'resolved',
  churchId: ChurchId.from(ID),
  volunteerId: VolunteerId.from(ID),
  hasVolunteerMembership: true,
  actor: {} as never,
  autoSelected: false,
};

beforeAll(async () => {
  const root = createCompositionRoot({
    config: withAllParkedOn(appConfig),
    sessionGateway: {
      lookup: async () => ({
        userId: UserId.from('sweep-user'),
        activeOrganizationId: null,
      }),
      setActiveChurch: async () => {},
    },
    activeChurchResolver: { resolve: async () => resolution },
    // Every authority check passes, so a request reaches the validator.
    authorityGuard: new Proxy(
      {},
      { get: () => async () => ({ allowed: true }) },
    ) as never,
  });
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

beforeEach(() => {
  resolution = RESOLVED;
});

function operations(): Operation[] {
  const paths = app.swagger().paths as Record<
    string,
    Record<string, OpenApiOperation>
  >;
  // The Better Auth proxy has no operationId: it isn't part of the contract.
  return Object.entries(paths).flatMap(([path, item]) =>
    Object.entries(item).flatMap(([method, operation]) =>
      operation.operationId === undefined
        ? []
        : [
            {
              method: method.toUpperCase() as Method,
              path,
              operationId: operation.operationId,
              takesPathId: (operation.parameters ?? []).some(
                (parameter) =>
                  parameter.in === 'path' && parameter.schema.format === 'uuid',
              ),
            },
          ],
    ),
  );
}

function inject({
  operation,
  idValue,
}: InjectInput): Promise<LightMyRequestResponse> {
  return app.inject({
    method: operation.method,
    url: operation.path.replace(/\{[^}]+\}/g, idValue),
  });
}

/**
 * The operations whose answer differs from the expected one, each as
 * `operationId: status body`, so one failure lists every route at once.
 */
async function mismatches(
  select: (operation: Operation) => boolean,
  send: (operation: Operation) => Promise<LightMyRequestResponse>,
  expected: (response: LightMyRequestResponse) => boolean,
): Promise<string[]> {
  const selected = operations().filter(select);
  expect(selected.length).toBeGreaterThan(0);
  const found: string[] = [];
  for (const operation of selected) {
    const response = await send(operation);
    if (!expected(response)) {
      found.push(
        `${operation.operationId}: ${response.statusCode} ${response.body}`,
      );
    }
  }
  return found;
}

function bodyIs(response: LightMyRequestResponse, body: unknown): boolean {
  try {
    expect(response.json()).toEqual(body);
    return true;
  } catch {
    return false;
  }
}

describe('the Origin check', () => {
  it('refuses a foreign Origin on every non-GET route with the exact FORBIDDEN body', async () => {
    const forbidden = {
      error: 'FORBIDDEN',
      message: m.error_forbidden({}, { locale }),
    };

    const found = await mismatches(
      (operation) => operation.method !== 'GET',
      (operation) =>
        app.inject({
          method: operation.method,
          url: operation.path.replace(/\{[^}]+\}/g, ID),
          headers: { origin: 'https://evil.example' },
        }),
      (response) => response.statusCode === 403 && bodyIs(response, forbidden),
    );

    expect(found).toEqual([]);
  });
});

describe('the Active Church hook', () => {
  it('answers its exact refusal wherever it answers 409 before a Church is chosen', async () => {
    resolution = { status: 'selection_required' };
    const refusal = {
      error: 'ACTIVE_CHURCH_SELECTION_REQUIRED',
      message: m.error_active_church_selection_required({}, { locale }),
    };

    const found = await mismatches(
      () => true,
      (operation) => inject({ operation, idValue: ID }),
      (response) => response.statusCode !== 409 || bodyIs(response, refusal),
    );

    expect(found).toEqual([]);
  });

  // A route's own 409 schema that refuses the hook's body (one requiring
  // `conflictingCycles` or `blockers`) turns the refusal into a 500.
  it('never turns its refusal into a 500', async () => {
    resolution = { status: 'selection_required' };

    const found = await mismatches(
      () => true,
      (operation) => inject({ operation, idValue: ID }),
      (response) => response.statusCode !== 500,
    );

    expect(found).toEqual([]);
  });
});

describe('the request validator', () => {
  it('refuses a malformed path id with 422 VALIDATION_ERROR on every route that takes one', async () => {
    const found = await mismatches(
      (operation) => operation.takesPathId,
      (operation) => inject({ operation, idValue: 'not-a-uuid' }),
      (response) =>
        response.statusCode === 422 &&
        response.json().error === 'VALIDATION_ERROR',
    );

    expect(found).toEqual([]);
  });

  // A route that declares its 422 as `{ error, message }` drops the issues
  // that name the refused field (#1262, user story 17).
  it('keeps the issues of its 422 on every route that takes a path id', async () => {
    const found = await mismatches(
      (operation) => operation.takesPathId,
      (operation) => inject({ operation, idValue: 'not-a-uuid' }),
      (response) =>
        Array.isArray(response.json().issues) &&
        response.json().issues.length > 0,
    );

    expect(found).toEqual([]);
  });
});

import { appendFileSync } from 'node:fs';
import { env } from '@church/env/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type AskedPermissions,
  findFalseDeclaration,
  recordAskedPermissions,
} from './asked-permissions';
import { PERSONA_KEYS, type PersonaKey } from './personas';
import { runRolledBack } from './rolled-back-case';
import {
  expectedWithSchedulingLocked,
  isSchedulingChange,
  lockScheduling,
} from './scheduling-locked';
import {
  expectedWithSchedulingOff,
  isSchedulingOperation,
  turnSchedulingOff,
} from './scheduling-off';
import { buildMatrixWorld, type MatrixWorld } from './world';
import { multipartFile } from '@/tests/test-support/multipart';

/** What a persona gets from an operation today. */
export type Expectation =
  | { outcome: 'allowed'; status: number }
  | { outcome: 'denied'; status: number; code: string | null };

/** The call went through: a 2xx. */
export function allowed(status: number): Expectation {
  return { outcome: 'allowed', status };
}

/**
 * The call was refused, with its status and the body's error code: the API's
 * `error`, Better Auth's `code`, or null when the body carries neither.
 */
export function denied(status: number, code: string | null): Expectation {
  return { outcome: 'denied', status, code };
}

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface MatrixFile {
  field: string;
  filename: string;
  contentType: string;
  bytes: Uint8Array;
}

export interface MatrixRequest {
  /** A value for each `{name}` of the route (`*` for Better Auth's). */
  params?: Record<string, string>;
  query?: Record<string, string>;
  /** A JSON body. */
  body?: unknown;
  /** A one-file multipart body, instead of `body`. */
  file?: MatrixFile;
}

export interface MatrixOperation<Targets> {
  method: HttpMethod;
  /** The route exactly as the OpenAPI document spells its path. */
  route: string;
  /** The OpenAPI operationId; null for Better Auth's catch-all routes. */
  operationId: string | null;
  /** Tells apart operations sharing one route: Better Auth's path. */
  variant?: string;
  /** The fixed seeded target, in words. */
  target: string;
  /** Rows the call needs, written inside its rolled-back transaction. */
  arrange?: (targets: Targets) => Promise<void>;
  request: (targets: Targets) => MatrixRequest;
  /** One row per persona: the type refuses a missing persona. */
  expected: Record<PersonaKey, Expectation>;
}

export interface RowGroup<Targets> {
  /** The area, e.g. `Church Settings`. */
  name: string;
  /** Finds the group's fixed targets in the seeded graph, once. */
  targets: (world: MatrixWorld) => Promise<Targets>;
  operations: readonly MatrixOperation<Targets>[];
}

export function defineRowGroup<Targets>(
  group: RowGroup<Targets>,
): RowGroup<Targets> {
  return group;
}

export function routeUrl(route: string, params: Record<string, string> = {}) {
  return route.replace(/\{([^}]+)\}/g, (_, name: string) => {
    const value = params[name];
    if (value === undefined) throw new Error(`${route} needs {${name}}.`);
    return name === '*' ? value : encodeURIComponent(value);
  });
}

function errorCode(body: string): string | null {
  try {
    const parsed: unknown = JSON.parse(body);
    if (parsed && typeof parsed === 'object') {
      if ('error' in parsed && typeof parsed.error === 'string') {
        return parsed.error;
      }
      if ('code' in parsed && typeof parsed.code === 'string') {
        return parsed.code;
      }
    }
  } catch {
    // Not JSON: no code.
  }
  return null;
}

/** Each case calls from its own address, so per-IP limits never carry over. */
let nextAddress = 0;
function clientAddress(): string {
  nextAddress += 1;
  return `10.${(nextAddress >> 16) & 255}.${(nextAddress >> 8) & 255}.${nextAddress & 255}`;
}

interface CallInput<Targets> {
  world: MatrixWorld;
  targets: Targets;
  operation: MatrixOperation<Targets>;
  persona: PersonaKey;
}

async function call<Targets>({
  world,
  targets,
  operation,
  persona,
}: CallInput<Targets>): Promise<Expectation> {
  const request = operation.request(targets);
  const { cookie } = world.personas[persona];
  const file = request.file ? multipartFile(request.file) : null;
  const query = new URLSearchParams(request.query).toString();
  const response = await world.app.inject({
    method: operation.method,
    url: `${routeUrl(operation.route, request.params)}${query ? `?${query}` : ''}`,
    remoteAddress: clientAddress(),
    headers: {
      origin: env.CORS_ORIGIN,
      ...(cookie ? { cookie } : {}),
      ...(file?.headers ?? {}),
    },
    ...(file
      ? { payload: file.payload }
      : request.body === undefined
        ? {}
        : { payload: request.body as object }),
  });
  return response.statusCode < 300
    ? allowed(response.statusCode)
    : denied(response.statusCode, errorCode(response.body));
}

interface RecordObservedInput<Targets> {
  group: RowGroup<Targets>;
  operation: MatrixOperation<Targets>;
  persona: PersonaKey;
  observed: Expectation;
  schedulingOff: boolean;
  schedulingLocked: boolean;
}

/**
 * With `AUTHORIZATION_MATRIX_RECORD=<file>` set, appends each observed result
 * to that file as a JSON line, for writing new rows. The assertion still runs.
 */
function recordObserved<Targets>({
  group,
  operation,
  persona,
  observed,
  schedulingOff,
  schedulingLocked,
}: RecordObservedInput<Targets>): void {
  const file = process.env.AUTHORIZATION_MATRIX_RECORD;
  if (!file) return;
  const { method, route, operationId, variant } = operation;
  appendFileSync(
    file,
    `${JSON.stringify({ group: group.name, method, route, operationId, variant, persona, schedulingOff, schedulingLocked, observed })}\n`,
  );
}

function operationName<Targets>({
  method,
  route,
  variant,
}: MatrixOperation<Targets>): string {
  return `${method} ${route}${variant ? ` [${variant}]` : ''}`;
}

/**
 * Registers one test per (operation, persona) of a row group, in random
 * order, each inside a transaction rolled back afterwards. Each also checks
 * that the request asked the permission its operation declares. Every case
 * runs a second time with Igreja Semente's Volunteer Scheduling off
 * (`scheduling-off.ts`), and a third with it locked (`scheduling-locked.ts`).
 */
export function describeRowGroup<Targets>(group: RowGroup<Targets>): void {
  describe(`authorization matrix: ${group.name}`, { shuffle: true }, () => {
    let world: MatrixWorld;
    let targets: Targets;
    let askedPermissions: AskedPermissions;

    beforeAll(async () => {
      askedPermissions = recordAskedPermissions();
      world = await buildMatrixWorld();
      targets = await group.targets(world);
    }, 300_000);

    afterAll(async () => {
      await world?.app.close();
    });

    interface RunCaseInput {
      operation: MatrixOperation<Targets>;
      persona: PersonaKey;
      schedulingOff: boolean;
      schedulingLocked: boolean;
    }

    const runCase = async ({
      operation,
      persona,
      schedulingOff,
      schedulingLocked,
    }: RunCaseInput) => {
      askedPermissions.take();
      const observed = await runRolledBack({
        pool: world.appPool,
        run: async () => {
          if (schedulingOff) {
            await turnSchedulingOff({ churchId: world.seeded.church.id });
          }
          if (schedulingLocked) {
            await lockScheduling({ churchId: world.seeded.church.id });
          }
          await operation.arrange?.(targets);
          return call({ world, targets, operation, persona });
        },
      });
      const { method, route, operationId } = operation;
      const asRow = { operationId, persona, expected: operation.expected };
      const expected = schedulingOff
        ? expectedWithSchedulingOff(asRow)
        : schedulingLocked
          ? expectedWithSchedulingLocked(asRow)
          : operation.expected[persona];
      recordObserved({
        group,
        operation,
        persona,
        observed,
        schedulingOff,
        schedulingLocked,
      });
      expect(observed).toEqual(expected);
      // A Module that is off, or a locked one's change, refuses before its
      // permission is asked.
      if (schedulingOff && isSchedulingOperation({ operationId })) return;
      if (schedulingLocked && isSchedulingChange({ operationId })) return;
      expect(
        findFalseDeclaration({
          operation: operationId ?? `${method} ${route}`,
          persona,
          asked: askedPermissions.take(),
        }),
      ).toBeNull();
    };

    for (const operation of group.operations) {
      for (const persona of PERSONA_KEYS) {
        it(`${operationName(operation)} as ${persona}`, () =>
          runCase({
            operation,
            persona,
            schedulingOff: false,
            schedulingLocked: false,
          }));
        it(`${operationName(operation)} as ${persona}, Scheduling off`, () =>
          runCase({
            operation,
            persona,
            schedulingOff: true,
            schedulingLocked: false,
          }));
        it(`${operationName(operation)} as ${persona}, Scheduling locked`, () =>
          runCase({
            operation,
            persona,
            schedulingOff: false,
            schedulingLocked: true,
          }));
      }
    }
  });
}

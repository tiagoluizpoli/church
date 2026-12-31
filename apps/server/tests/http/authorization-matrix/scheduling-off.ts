import { isDeepStrictEqual } from 'node:util';
import { churchModule, db } from '@church/db';
import { and, eq } from 'drizzle-orm';
import { denied, type Expectation } from './matrix';
import type { PersonaKey } from './personas';
import { schedulingOperations } from '@/modules/scheduling/domain/permissions/scheduling-operations';

/**
 * The personas who are members of Igreja Semente, whatever their role: with
 * Volunteer Scheduling off there, each gets 403 `MODULE_OFF` from every
 * Scheduling operation (spec #1549). Signed out, no Church and stale membership
 * are refused before, and the second Church's Admin calls from a Church that
 * has it on, so all four answer as with it on.
 */
export const MEMBERS_OF_THE_OFF_CHURCH: ReadonlySet<PersonaKey> = new Set([
  'churchOwner',
  'churchAdmin',
  'ministryAdmin',
  'leader',
  'member',
  'volunteer',
  'financeOnly',
]);

const SCHEDULING_OPERATIONS: ReadonlySet<string> = new Set(
  Object.keys(schedulingOperations),
);

export interface SchedulingOffInput {
  operationId: string | null;
}

/** A Volunteer Scheduling operation, as its Module declares it. */
export function isSchedulingOperation({
  operationId,
}: SchedulingOffInput): boolean {
  return operationId !== null && SCHEDULING_OPERATIONS.has(operationId);
}

export interface ExpectedWithSchedulingOffInput extends SchedulingOffInput {
  persona: PersonaKey;
  /** The row's answers with it on. */
  expected: Record<PersonaKey, Expectation>;
}

/** Fastify's own answer for a route nobody registered, such as a parked one. */
const UNSERVED = denied(404, 'Not Found');

/** A parked route is not served: it answers even the signed out with Fastify's own 404. */
export function isServed({
  signedOut,
}: Record<PersonaKey, Expectation>): boolean {
  return !isDeepStrictEqual(signedOut, UNSERVED);
}

/** What a persona gets while Igreja Semente has Volunteer Scheduling off. */
export function expectedWithSchedulingOff({
  operationId,
  persona,
  expected,
}: ExpectedWithSchedulingOffInput): Expectation {
  const refused =
    isSchedulingOperation({ operationId }) &&
    isServed(expected) &&
    MEMBERS_OF_THE_OFF_CHURCH.has(persona);
  return refused ? denied(403, 'MODULE_OFF') : expected[persona];
}

export interface TurnSchedulingOffInput {
  churchId: string;
}

/** Turns Volunteer Scheduling off in the case's own rolled-back transaction. */
export async function turnSchedulingOff({
  churchId,
}: TurnSchedulingOffInput): Promise<void> {
  const turnedOff = await db
    .update(churchModule)
    .set({ isOn: false, changedAt: new Date() })
    .where(
      and(
        eq(churchModule.churchId, churchId),
        eq(churchModule.module, 'scheduling'),
      ),
    )
    .returning({ churchId: churchModule.churchId });
  if (turnedOff.length !== 1) {
    throw new Error(
      'Igreja Semente has no Volunteer Scheduling row to turn off',
    );
  }
}

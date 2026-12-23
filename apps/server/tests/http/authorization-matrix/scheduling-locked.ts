import { churchModule, db } from '@church/db';
import { and, eq } from 'drizzle-orm';
import { denied, type Expectation } from './matrix';
import type { PersonaKey } from './personas';
import { isServed, MEMBERS_OF_THE_OFF_CHURCH } from './scheduling-off';
import { permissionCatalog } from '@/main/di/permission-catalog';
import { schedulingOperations } from '@/modules/scheduling/domain/permissions/scheduling-operations';

/**
 * The Volunteer Scheduling operations that ask a `change` permission: while the
 * Module is locked in Igreja Semente, each of its members gets 403
 * `MODULE_LOCKED` from them (spec #1552). A `read` answers as with it unlocked.
 */
const CHANGE_OPERATIONS: ReadonlySet<string> = new Set(
  Object.entries(schedulingOperations)
    .filter(
      ([, declaration]) =>
        'permission' in declaration &&
        permissionCatalog.permissions.get(declaration.permission)?.kind ===
          'change',
    )
    .map(([operationId]) => operationId),
);

/**
 * Operations that answer otherwise while locked, with why. None yet: ticket 2
 * of #1552 adds `openCycle`'s.
 */
export const LOCKED_EXCEPTIONS: ReadonlyMap<
  string,
  (input: ExpectedWithSchedulingLockedInput) => Expectation
> = new Map();

export interface SchedulingLockedInput {
  operationId: string | null;
}

/** A Volunteer Scheduling operation that asks a `change` permission. */
export function isSchedulingChange({
  operationId,
}: SchedulingLockedInput): boolean {
  return operationId !== null && CHANGE_OPERATIONS.has(operationId);
}

export interface ExpectedWithSchedulingLockedInput
  extends SchedulingLockedInput {
  persona: PersonaKey;
  /** The row's answers with it unlocked. */
  expected: Record<PersonaKey, Expectation>;
}

/** What a persona gets while Igreja Semente has Volunteer Scheduling locked. */
export function expectedWithSchedulingLocked(
  input: ExpectedWithSchedulingLockedInput,
): Expectation {
  const { operationId, persona, expected } = input;
  const exception = operationId && LOCKED_EXCEPTIONS.get(operationId);
  if (exception) return exception(input);
  const refused =
    isSchedulingChange({ operationId }) &&
    isServed(expected) &&
    MEMBERS_OF_THE_OFF_CHURCH.has(persona);
  return refused ? denied(403, 'MODULE_LOCKED') : expected[persona];
}

export interface LockSchedulingInput {
  churchId: string;
}

/** Locks Volunteer Scheduling in the case's own rolled-back transaction. */
export async function lockScheduling({
  churchId,
}: LockSchedulingInput): Promise<void> {
  const locked = await db
    .update(churchModule)
    .set({ lockedSince: new Date() })
    .where(
      and(
        eq(churchModule.churchId, churchId),
        eq(churchModule.module, 'scheduling'),
      ),
    )
    .returning({ churchId: churchModule.churchId });
  if (locked.length !== 1) {
    throw new Error('Igreja Semente has no Volunteer Scheduling row to lock');
  }
}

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

/** The in-use 409 turns into Scheduling's read-only 409; nothing else changes. */
function readOnlyWhenInUse({
  persona,
  expected,
}: ExpectedWithSchedulingLockedInput): Expectation {
  const answer = expected[persona];
  return answer.status === 409 ? denied(409, 'SCHEDULING_READ_ONLY') : answer;
}

/**
 * Operations that answer otherwise while locked, with why.
 * - `openCycle`, a Core operation: nothing new is started under the Lock, so
 *   Scheduling's `guardOpen` refuses whoever may open (spec #1552 section 10).
 * - `archiveMinistryRole`, `archiveSector`: the matrix's held Role and Sector
 *   are in a Configuração padrão, which stays read-only, so the in-use refusal
 *   answers with Scheduling's own code (spec #1552 section 10, #1807).
 */
export const LOCKED_EXCEPTIONS: ReadonlyMap<
  string,
  (input: ExpectedWithSchedulingLockedInput) => Expectation
> = new Map([
  [
    'openCycle',
    ({ persona, expected }: ExpectedWithSchedulingLockedInput) =>
      expected[persona].outcome === 'allowed'
        ? denied(403, 'MODULE_LOCKED')
        : expected[persona],
  ],
  ['archiveMinistryRole', readOnlyWhenInUse],
  ['archiveSector', readOnlyWhenInUse],
]);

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

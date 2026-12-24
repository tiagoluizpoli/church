import { bill, operatorAction, user } from '@church/db';
import { asc, eq } from 'drizzle-orm';
import { vi } from 'vitest';
import type { IBillWaiver } from '@/modules/billing/domain/contracts/application/bill-waiver';
import { PLATFORM_OPERATOR_EMAIL } from '@/scripts/ensure-platform-operator';
import { runOperatorCommand } from '@/scripts/operator';
import { testDb as db } from '@/tests/integration/repositories/setup';
import { operatorBilling } from '@/tests/test-support/operator-billing';

const CONNECTED = {
  environment: 'staging',
  database: 'church_staging',
  role: 'church_staging',
};

export const WAIVER_REASON = 'Test: the Church was charged by mistake';

/** `operator setup-identity`: every changing command refuses until it ran. */
export async function setUpOperator(): Promise<void> {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  try {
    await runOperatorCommand({
      db,
      billing: operatorBilling,
      argv: ['setup-identity', '--environment', 'staging'],
      connected: CONNECTED,
    });
  } finally {
    log.mockRestore();
  }
}

export interface WaiveCommandInput {
  waiver: IBillWaiver;
  church: string;
  /** `yyyy-MM`, as typed. */
  month: string;
  /** Null leaves `--reason` out. */
  reason?: string | null;
  confirm?: boolean;
  /** Typed after the rest, as given. */
  extra?: string[];
}

/** `operator waive` as typed, its printed lines; a refused run throws its sentence (exit 1). */
export async function waiveCommand({
  waiver,
  church,
  month,
  reason = WAIVER_REASON,
  confirm = true,
  extra = [],
}: WaiveCommandInput): Promise<string> {
  const argv = [
    'waive',
    '--environment',
    'staging',
    '--church',
    church,
    '--month',
    month,
    ...(reason === null ? [] : ['--reason', reason]),
    ...(confirm ? ['--confirm'] : []),
    ...extra,
  ];
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  try {
    await runOperatorCommand({
      db,
      billing: operatorBilling,
      argv,
      connected: CONNECTED,
      waiver,
    });
    return log.mock.calls.map(([line]) => String(line)).join('\n');
  } finally {
    log.mockRestore();
  }
}

/** The sentence a refused `operator waive` exits 1 with. */
export async function waiveRefusal(input: WaiveCommandInput): Promise<string> {
  try {
    await waiveCommand(input);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error('operator waive did not refuse');
}

/** The Platform Operator's User id, once setup-identity has run. */
export async function platformOperatorId(): Promise<string> {
  // list-order: a lookup by the unique email
  const [row] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, PLATFORM_OPERATOR_EMAIL));
  if (!row) throw new Error('No Platform Operator');
  return row.id;
}

/** Every Waiver's Operator Action, oldest first. */
export const waiverActions = () =>
  db
    .select({
      at: operatorAction.at,
      operatorId: operatorAction.operatorId,
      churchId: operatorAction.churchId,
      churchName: operatorAction.churchName,
      reason: operatorAction.reason,
      before: operatorAction.before,
      after: operatorAction.after,
    })
    .from(operatorAction)
    .where(eq(operatorAction.kind, 'bill_waived'))
    .orderBy(asc(operatorAction.at), asc(operatorAction.id));

/** A Bill's status and why it was forgiven. */
export async function waiverStateOf(billId: string) {
  // list-order: a lookup by primary key
  const [row] = await db
    .select({ status: bill.status, forgivenReason: bill.forgivenReason })
    .from(bill)
    .where(eq(bill.id, billId));
  return row;
}

import { appConfig } from '@church/app-config';
import {
  bill,
  billedMonth,
  billLine,
  memberCount,
  organization,
  priceTable,
} from '@church/db';
import {
  type CalendarDay,
  type Instant,
  parseInstant,
  setTestClock,
} from '@lunalabs/time';
import { and, asc, eq } from 'drizzle-orm';
import { IssueBillsJob } from '@/modules/billing/application/issue-bills-job';
import type { IssueBillsJobDependencies } from '@/modules/billing/domain/contracts/application/issue-bills-job';
import { DrizzleBillRepository } from '@/modules/billing/infrastructure/repositories/drizzle-bill.repository';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { buildChurch } from '@/seeds/builders/church';
import type { ErrorReporter } from '@/shared/domain/contracts/infrastructure/error-reporter';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import { testDb as db } from '@/tests/integration/repositories/setup';
import {
  buildBillIssuer,
  RecordingErrorReporter,
} from '@/tests/test-support/bill-issuer';
import { buildPerson } from '@/tests/test-support/church-modules';
import { buildLaunchPrices } from '@/tests/test-support/price-table';
import type { UserHeaderApp } from '@/tests/test-support/user-header-app';

/** São Paulo is UTC−3 all year: no daylight saving since 2019. */
const SAO_PAULO_OFFSET = '-03:00';

/** An instant given as São Paulo's wall clock, `2027-04-01 00:05`. */
export const saoPaulo = (wallClock: string): Instant =>
  parseInstant({
    value: new Date(
      `${wallClock.replace(' ', 'T')}:00${SAO_PAULO_OFFSET}`,
    ).toISOString(),
  });

/** Long before any test clock: every Church here was created then. */
export const LONG_AGO = new Date('2026-01-01T03:00:00.000Z');

export interface BuildBillChurchInput {
  id: string;
  slug: string;
  /** The first day of Scheduling's Trial, in São Paulo. */
  trialStartDay: CalendarDay;
  createdAt?: Date;
  timezone?: string;
}

/**
 * A Church with Volunteer Scheduling on since `trialStartDay`, the Terms
 * accepted, an Owner (`<slug>-owner`) and an Admin (`<slug>-admin`), created
 * at `createdAt`: Bills are issued only for months that started after it.
 */
export async function buildBillChurch({
  id,
  slug,
  trialStartDay,
  createdAt = LONG_AGO,
  timezone = 'America/Sao_Paulo',
}: BuildBillChurchInput) {
  await buildChurch({ db, id, name: slug, slug, timezone, trialStartDay });
  await db
    .update(organization)
    .set({ createdAt })
    .where(eq(organization.id, id));
  await buildPerson({ key: `${slug}-owner`, church: id, roles: ['owner'] });
  await buildPerson({ key: `${slug}-admin`, church: id, roles: ['admin'] });
}

/** The prices as migrations write them, once per test database. */
export const buildPrices = buildLaunchPrices;

export interface SetHighestCountInput {
  churchId: string;
  month: CalendarDay;
  count: number;
}

/** A month's highest member count, as `billing.count-members` keeps it. */
export async function setHighestCount({
  churchId,
  month,
  count,
}: SetHighestCountInput) {
  await db
    .insert(memberCount)
    .values({
      churchId,
      month: new Date(`${month}T00:00:00.000Z`),
      highestCount: count,
      countedAt: LONG_AGO,
    })
    .onConflictDoUpdate({
      target: [memberCount.churchId, memberCount.month],
      set: { highestCount: count },
    });
}

export interface DropPriceInput {
  module?: string;
  memberRange: number;
}

/** Removes a Range's price: the Platform Operator forgot to set it. */
export async function dropPrice({
  module = 'scheduling',
  memberRange,
}: DropPriceInput) {
  await db
    .delete(priceTable)
    .where(
      and(
        eq(priceTable.module, module),
        eq(priceTable.memberRange, memberRange),
      ),
    );
}

const dayOf = (date: Date | null) =>
  date === null ? null : date.toISOString().slice(0, 10);

/** A Church's Bills, by month, with their lines in day order. */
export async function billsOf(churchId: string) {
  const bills = await db
    .select()
    .from(bill)
    .where(eq(bill.churchId, churchId))
    .orderBy(asc(bill.month));
  const issued = [];
  for (const row of bills) {
    const lines = await db
      .select()
      .from(billLine)
      .where(eq(billLine.billId, row.id))
      .orderBy(asc(billLine.firstDay), asc(billLine.id));
    issued.push({
      month: dayOf(row.month),
      status: row.status,
      dueOn: dayOf(row.dueOn),
      memberCount: row.memberCount,
      memberRange: row.memberRange,
      totalCentavos: row.totalCentavos,
      payerLegalName: row.payerLegalName,
      lines: lines.map((line) => ({
        module: line.module,
        kind: line.kind,
        firstDay: dayOf(line.firstDay),
        lastDay: dayOf(line.lastDay),
        days: line.days,
        unitPriceReais: line.unitPriceReais,
        amountCentavos: line.amountCentavos,
      })),
    });
  }
  return issued;
}

/** The month's Bill, or undefined. */
export const billFor = async (churchId: string, month: CalendarDay) =>
  (await billsOf(churchId)).find((row) => row.month === month);

export interface PayUnpaidBillsInput {
  churchId: string;
  /** The day paid, learnt at noon in São Paulo. */
  paidOn: CalendarDay;
}

/** Marks the Church's unpaid Bills paid, so none of them leaves it overdue. */
export async function payUnpaidBills({
  churchId,
  paidOn,
}: PayUnpaidBillsInput) {
  await db
    .update(bill)
    .set({
      status: 'paid',
      paidOn: new Date(`${paidOn}T00:00:00.000Z`),
      paidLearntAt: new Date(`${paidOn}T12:00:00${SAO_PAULO_OFFSET}`),
    })
    .where(and(eq(bill.churchId, churchId), eq(bill.status, 'unpaid')));
}

/** A Church's settled months, and whether each has a Bill. */
export async function billedMonthsOf(churchId: string) {
  const rows = await db
    .select()
    .from(billedMonth)
    .where(eq(billedMonth.churchId, churchId))
    .orderBy(asc(billedMonth.month));
  return rows.map((row) => ({
    month: dayOf(row.month),
    hasBill: row.billId !== null,
  }));
}

/** A whole-month line at R$ 99, 151–500's launch price. */
export const fullLine = (
  firstDay: CalendarDay,
  lastDay: CalendarDay,
  days: number,
  unitPriceReais = 99,
) => ({
  module: 'scheduling',
  kind: 'full',
  firstDay,
  lastDay,
  days,
  unitPriceReais,
  amountCentavos: unitPriceReais * 100,
});

/** A pro-rated line, its amount worked by hand. */
export const proRatedLine = (
  firstDay: CalendarDay,
  lastDay: CalendarDay,
  days: number,
  amountCentavos: number,
  unitPriceReais = 99,
) => ({
  module: 'scheduling',
  kind: 'pro-rated',
  firstDay,
  lastDay,
  days,
  unitPriceReais,
  amountCentavos,
});

export interface BuildIssueBillsJobInput {
  errorReporter?: ErrorReporter;
  issuesBills?: boolean;
  /** Core's command; by default one that fails: these Churches have nothing locked. */
  moduleLockCommands?: IssueBillsJobDependencies['moduleLockCommands'];
}

const NO_LOCK_EXPECTED: IssueBillsJobDependencies['moduleLockCommands'] = {
  turnOffAutomatically: async () => {
    throw new Error("A locked Module: run the server's own job instead");
  },
};

/** `billing.issue-bills` alone, as the composition root builds it. */
export function buildIssueBillsJob({
  errorReporter = new RecordingErrorReporter(),
  issuesBills = true,
  moduleLockCommands = NO_LOCK_EXPECTED,
}: BuildIssueBillsJobInput = {}) {
  return new IssueBillsJob({
    billRepository: new DrizzleBillRepository({ db }),
    churchAccessRepository: new DrizzleChurchAccessRepository({ db }),
    billIssuer: buildBillIssuer({
      switchableModules: ['scheduling'],
      errorReporter,
      issuesBills,
    }),
    moduleLockCommands,
    unitOfWork: new DrizzleUnitOfWork({ db }),
    issuesBills,
    policy: appConfig.billing,
  });
}

/** One tick of the server's own Timed work at `instant`, every job due. */
export async function runTimedWorkAt(server: UserHeaderApp, instant: Instant) {
  setTestClock({ instant });
  await server.root.timedWork.runner.runDue({ logError: () => {} });
}

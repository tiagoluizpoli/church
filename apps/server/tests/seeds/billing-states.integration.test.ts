import {
  account,
  bill,
  billedMonth,
  billingProfile,
  churchModule,
  courtesyPeriod,
  cycle,
  event,
  eventTimeBlock,
  fakeProviderInvoice,
  graceTimeline,
  invitation,
  member,
  memberCount,
  moduleTrial,
  operatorAction,
  organization,
  serviceInvoice,
  termsAcceptance,
  user,
} from '@church/db';
import {
  parseCalendarDay,
  parseInstant,
  resetClock,
  setTestClock,
} from '@lunalabs/time';
import { verifyPassword } from 'better-auth/crypto';
import { and, count, eq } from 'drizzle-orm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { deriveSeedId } from '@/seeds/builders/derived-id';
import { runSeedRecipe } from '@/seeds/recipe';
import {
  type BillingStatesRecipeResult,
  createBillingStatesRecipe,
} from '@/seeds/recipes/billing-states';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';
import { storedChurchRole } from '@/tests/test-support/stored-church-role';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

let server: UserHeaderApp;

beforeAll(async () => {
  server = await startUserHeaderApp();
});

afterAll(async () => {
  await server.app.close();
});

beforeEach(async () => {
  await truncateAll();
});

afterEach(() => {
  resetClock();
});

type SeededChurchKey = keyof BillingStatesRecipeResult['churches'];

/** `getChurchModules` as the seeded Owner of that Church reads it. */
async function modulesOf(
  seeded: BillingStatesRecipeResult,
  key: SeededChurchKey,
) {
  const { church, owner } = seeded.churches[key];
  const res = await server.call({
    as: owner.userId,
    church: church.id,
    method: 'GET',
    path: '/church-settings/modules',
  });
  expect(res.statusCode).toBe(200);
  return res.json();
}

/** The state every Church shows, Volunteer Scheduling first. */
async function statesOf(seeded: BillingStatesRecipeResult) {
  const states: Record<string, unknown> = {};
  for (const key of Object.keys(seeded.churches) as SeededChurchKey[]) {
    const { memberCount, memberRange, modules } = await modulesOf(seeded, key);
    const { trial, chargeableFrom, turningOff, isOn } = modules[0];
    states[key] = {
      memberCount,
      memberRange,
      isOn,
      trial,
      chargeableFrom,
      turningOff,
    };
  }
  return states;
}

const ROW_TABLES = {
  organization,
  user,
  account,
  member,
  invitation,
  churchModule,
  moduleTrial,
  termsAcceptance,
  memberCount,
  bill,
  billedMonth,
  billingProfile,
  graceTimeline,
  cycle,
  event,
  eventTimeBlock,
  courtesyPeriod,
  serviceInvoice,
  fakeProviderInvoice,
};

async function rowCounts() {
  const counts: Record<string, number> = {};
  for (const [name, table] of Object.entries(ROW_TABLES)) {
    const [row] = await testDb.select({ value: count() }).from(table);
    counts[name] = row?.value ?? 0;
  }
  return counts;
}

const ONE_OWNER = { memberCount: 1, memberRange: { from: 0, upTo: 150 } };

describe('billing-states seed recipe', () => {
  it.each([
    {
      // 12:00 on 20/01/2027 in São Paulo.
      now: '2027-01-20T15:00:00.000Z',
      anchor: '2027-01-20',
      expected: {
        trialEndingSoon: {
          ...ONE_OWNER,
          isOn: true,
          trial: {
            startedAt: '2026-12-25T03:00:00.000Z',
            lastDay: '2027-01-23',
          },
          chargeableFrom: '2027-01-24',
          turningOff: null,
        },
        costingMoney: {
          ...ONE_OWNER,
          isOn: true,
          trial: {
            startedAt: '2026-12-11T03:00:00.000Z',
            lastDay: '2027-01-09',
          },
          chargeableFrom: '2027-01-10',
          turningOff: null,
        },
        turningOffAtMonthEnd: {
          ...ONE_OWNER,
          isOn: true,
          trial: {
            startedAt: '2026-12-11T03:00:00.000Z',
            lastDay: '2027-01-09',
          },
          chargeableFrom: '2027-01-10',
          turningOff: {
            kind: 'requested',
            requestedAt: '2027-01-20T03:00:00.000Z',
            appliesNotBefore: '2027-02-01T03:00:00.000Z',
            latestAt: '2027-02-02T03:00:00.000Z',
          },
        },
        nearNextRange: {
          memberCount: 135,
          memberRange: { from: 0, upTo: 150 },
          isOn: true,
          trial: {
            startedAt: '2027-01-20T03:00:00.000Z',
            lastDay: '2027-02-18',
          },
          chargeableFrom: '2027-02-19',
          turningOff: null,
        },
      },
    },
    {
      // 22:00 on 27/02/2027 in São Paulo, already 28/02 in UTC.
      now: '2027-02-28T01:00:00.000Z',
      anchor: '2027-02-27',
      expected: {
        trialEndingSoon: {
          ...ONE_OWNER,
          isOn: true,
          trial: {
            startedAt: '2027-02-01T03:00:00.000Z',
            lastDay: '2027-03-02',
          },
          chargeableFrom: '2027-03-03',
          turningOff: null,
        },
        costingMoney: {
          ...ONE_OWNER,
          isOn: true,
          trial: {
            startedAt: '2027-01-18T03:00:00.000Z',
            lastDay: '2027-02-16',
          },
          chargeableFrom: '2027-02-17',
          turningOff: null,
        },
        turningOffAtMonthEnd: {
          ...ONE_OWNER,
          isOn: true,
          trial: {
            startedAt: '2027-01-18T03:00:00.000Z',
            lastDay: '2027-02-16',
          },
          chargeableFrom: '2027-02-17',
          turningOff: {
            kind: 'requested',
            requestedAt: '2027-02-27T03:00:00.000Z',
            appliesNotBefore: '2027-03-01T03:00:00.000Z',
            latestAt: '2027-03-02T03:00:00.000Z',
          },
        },
        nearNextRange: {
          memberCount: 135,
          memberRange: { from: 0, upTo: 150 },
          isOn: true,
          trial: {
            startedAt: '2027-02-27T03:00:00.000Z',
            lastDay: '2027-03-28',
          },
          chargeableFrom: '2027-03-29',
          turningOff: null,
        },
      },
    },
  ])('shows each Church in its state to its Owner, on $anchor', async ({
    now,
    anchor,
    expected,
  }) => {
    setTestClock({ instant: parseInstant({ value: now }) });
    const seeded = await runSeedRecipe({
      db: testDb,
      recipe: createBillingStatesRecipe({
        anchor: parseCalendarDay({ value: anchor }),
      }),
    });

    // The Churches with a Bill use Scheduling as Igreja Já Paga does, but the
    // one with nothing to lock and the one under a Courtesy, which are off.
    const { costingMoney } = expected;
    expect(await statesOf(seeded)).toEqual({
      ...expected,
      billUnpaid: costingMoney,
      billPaid: costingMoney,
      billNoPayer: costingMoney,
      graceOverdue: costingMoney,
      graceWaiting: costingMoney,
      graceLocked: costingMoney,
      graceNothingToLock: { ...costingMoney, isOn: false },
      courtesy: { ...costingMoney, isOn: false },
      billWaived: costingMoney,
      billInvoices: costingMoney,
    });
  });

  it('gives three Churches this month’s Bill: unpaid, paid and with no payer', async () => {
    // 12:00 on 20/01/2027 in São Paulo: issued that day, due nine days on.
    setTestClock({
      instant: parseInstant({ value: '2027-01-20T15:00:00.000Z' }),
    });
    const seeded = await runSeedRecipe({
      db: testDb,
      recipe: createBillingStatesRecipe({}),
    });

    const current: Record<string, unknown> = {};
    for (const key of ['billUnpaid', 'billPaid', 'billNoPayer'] as const) {
      const { church, owner } = seeded.churches[key];
      const res = await server.call({
        as: owner.userId,
        church: church.id,
        method: 'GET',
        path: '/billing',
      });
      expect(res.statusCode).toBe(200);
      const { currentBill } = res.json();
      current[key] = {
        month: currentBill.month,
        dueOn: currentBill.dueOn,
        totalCentavos: currentBill.totalCentavos,
        standing: currentBill.standing,
      };
    }

    const issued = {
      month: '2027-01-01',
      dueOn: '2027-01-29',
      totalCentavos: 5000,
    };
    expect(current).toEqual({
      billUnpaid: { ...issued, standing: 'open' },
      billPaid: { ...issued, standing: 'paid' },
      billNoPayer: { ...issued, standing: 'no-payer' },
    });
  });

  it('leaves four Churches late: overdue, waiting, locked and nothing to lock', async () => {
    // 12:00 on 20/01/2027 in São Paulo.
    setTestClock({
      instant: parseInstant({ value: '2027-01-20T15:00:00.000Z' }),
    });
    const seeded = await runSeedRecipe({
      db: testDb,
      recipe: createBillingStatesRecipe({}),
    });

    const read: Record<string, unknown> = {};
    for (const key of [
      'graceOverdue',
      'graceWaiting',
      'graceLocked',
      'graceNothingToLock',
    ] as const) {
      const { church, owner } = seeded.churches[key];
      const request = { as: owner.userId, church: church.id, method: 'GET' };
      const standing = await server.call({
        ...request,
        method: 'GET',
        path: '/billing/standing',
      });
      const capabilities = await server.call({
        ...request,
        method: 'GET',
        path: '/caller-capabilities',
      });
      expect(standing.statusCode).toBe(200);
      expect(capabilities.statusCode).toBe(200);
      const { overdueBills, nothingToLock } = standing.json();
      read[key] = {
        nothingToLock,
        moduleLocks: capabilities.json().moduleLocks,
        bills: overdueBills.map(
          (overdue: Record<string, unknown>) =>
            `${overdue.dueOn} ${overdue.daysLate} ${overdue.lockOn}`,
        ),
      };
    }

    const scheduling = { module: 'scheduling' };
    const unlocked = { ...scheduling, locked: false, lockWaiting: false };
    expect(read).toEqual({
      graceOverdue: {
        nothingToLock: false,
        moduleLocks: [unlocked],
        bills: ['2027-01-12 8 2027-01-27'],
      },
      graceWaiting: {
        nothingToLock: false,
        moduleLocks: [{ ...unlocked, lockWaiting: true }],
        bills: ['2027-01-04 16 2027-01-19'],
      },
      graceLocked: {
        nothingToLock: false,
        moduleLocks: [{ ...unlocked, locked: true }],
        bills: ['2026-12-31 20 2027-01-15'],
      },
      graceNothingToLock: {
        nothingToLock: true,
        moduleLocks: [],
        bills: ['2027-01-12 8 2027-01-27'],
      },
    });
  });

  it('leaves one Church under a Courtesy past its ending notice and one with a waived Bill', async () => {
    // 12:00 on 20/01/2027 in São Paulo.
    setTestClock({
      instant: parseInstant({ value: '2027-01-20T15:00:00.000Z' }),
    });
    const seeded = await runSeedRecipe({
      db: testDb,
      recipe: createBillingStatesRecipe({}),
    });
    const read = async (key: SeededChurchKey, path: string) => {
      const { church, owner } = seeded.churches[key];
      const res = await server.call({
        as: owner.userId,
        church: church.id,
        method: 'GET',
        path,
      });
      expect(res.statusCode).toBe(200);
      return res.json();
    };

    expect((await read('courtesy', '/billing')).courtesy).toEqual({
      until: '2027-02-18',
      endingNoticeSent: true,
    });
    expect((await modulesOf(seeded, 'courtesy')).modules[0].free).toEqual({
      lastDay: '2027-02-18',
    });
    const { bills } = await read('billWaived', '/billing/bills?limit=10');
    expect(
      bills.map((past: Record<string, unknown>) => ({
        month: past.month,
        totalCentavos: past.totalCentavos,
        forgivenReason: past.forgivenReason,
        canPay: past.canPay,
      })),
    ).toEqual([
      {
        month: '2026-12-01',
        totalCentavos: 5000,
        forgivenReason: 'waived',
        canPay: false,
      },
    ]);
    expect((await read('billWaived', '/billing')).currentBill).toBeNull();
  });

  it('gives one Church a Bill in each Service Invoice state, the ready one to download', async () => {
    // 12:00 on 20/01/2027 in São Paulo.
    setTestClock({
      instant: parseInstant({ value: '2027-01-20T15:00:00.000Z' }),
    });
    const seeded = await runSeedRecipe({
      db: testDb,
      recipe: createBillingStatesRecipe({}),
    });
    const { church, owner } = seeded.churches.billInvoices;
    const read = async (path: string) => {
      const res = await server.call({
        as: owner.userId,
        church: church.id,
        method: 'GET',
        path,
      });
      expect(res.statusCode).toBe(200);
      return res.json();
    };

    const { currentBill } = await read('/billing');
    const { bills, showsServiceInvoices } = await read('/billing/bills');

    expect(showsServiceInvoices).toBe(true);
    expect(
      [currentBill, ...bills].map((shown: Record<string, unknown>) => ({
        month: shown.month,
        standing: shown.standing,
        serviceInvoice: shown.serviceInvoice,
      })),
    ).toEqual([
      {
        month: '2027-01-01',
        standing: 'paid',
        serviceInvoice: { state: 'issuing', canDownload: false },
      },
      {
        month: '2026-12-01',
        standing: 'paid',
        serviceInvoice: { state: 'ready', canDownload: true },
      },
      {
        month: '2026-11-01',
        standing: 'paid',
        serviceInvoice: { state: 'late', canDownload: false },
      },
      {
        month: '2026-10-01',
        standing: 'paid',
        serviceInvoice: { state: 'cancelled', canDownload: false },
      },
      { month: '2026-09-01', standing: 'nothing-to-pay', serviceInvoice: null },
    ]);
    const [ready] = bills;
    const { pdfUrl } = await read(`/billing/bills/${ready.id}/service-invoice`);
    expect(pdfUrl).toBe(
      'https://fake-invoices.invalid/b111ca00-0000-4000-8000-000000009015.pdf',
    );
  });

  it('gives each Church an Owner who can sign in', async () => {
    const seeded = await runSeedRecipe({
      db: testDb,
      recipe: createBillingStatesRecipe({}),
    });

    for (const { church, owner } of Object.values(seeded.churches)) {
      const [userRow] = await testDb
        .select()
        .from(user)
        .where(eq(user.id, owner.userId));
      expect(userRow).toMatchObject({
        email: owner.email,
        emailVerified: true,
      });
      const [credential] = await testDb
        .select()
        .from(account)
        .where(
          and(
            eq(account.userId, owner.userId),
            eq(account.providerId, 'credential'),
          ),
        );
      expect(
        await verifyPassword({
          hash: credential?.password ?? '',
          password: owner.password,
        }),
      ).toBe(true);
      const memberships = await testDb
        .select({ churchId: member.organizationId, role: storedChurchRole })
        .from(member)
        .where(eq(member.userId, owner.userId));
      expect(memberships).toEqual([{ churchId: church.id, role: 'owner' }]);
    }
  });

  it('loads twice without error and without a duplicated row', async () => {
    setTestClock({
      instant: parseInstant({ value: '2027-01-20T15:00:00.000Z' }),
    });
    const recipe = createBillingStatesRecipe({});
    const first = await runSeedRecipe({ db: testDb, recipe });
    const counts = await rowCounts();
    const states = await statesOf(first);

    const second = await runSeedRecipe({ db: testDb, recipe });

    expect(second).toEqual(first);
    expect(await rowCounts()).toEqual(counts);
    expect(await statesOf(second)).toEqual(states);
  });

  it('keeps one Operator Action per Church across a reload, under its derived id', async () => {
    setTestClock({
      instant: parseInstant({ value: '2027-01-20T15:00:00.000Z' }),
    });
    const recipe = createBillingStatesRecipe({});
    await runSeedRecipe({ db: testDb, recipe });
    const seeded = await runSeedRecipe({ db: testDb, recipe });

    const churchIds = Object.values(seeded.churches).map(
      ({ church }) => church.id,
    );
    const rows = await testDb
      .select({ id: operatorAction.id, churchId: operatorAction.churchId })
      .from(operatorAction);
    expect(rows).toHaveLength(churchIds.length);
    expect(rows).toEqual(
      expect.arrayContaining(
        churchIds.map((churchId) => ({
          id: deriveSeedId({ kind: 'operator-action', parentIds: [churchId] }),
          churchId,
        })),
      ),
    );
  });
});

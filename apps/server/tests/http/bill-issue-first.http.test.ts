import { churchModule } from '@church/db';
import {
  type CalendarDay,
  parseCalendarDay,
  resetClock,
  setTestClock,
  toDate,
} from '@lunalabs/time';
import { and, eq } from 'drizzle-orm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import {
  BILL_MONTH_TAG,
  BillPriceMissingError,
} from '@/modules/billing/domain/errors/bill-price-missing-error';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import { RecordingErrorReporter } from '@/tests/test-support/bill-issuer';
import {
  billedMonthsOf,
  billFor,
  billsOf,
  buildBillChurch,
  buildPrices,
  dropPrice,
  proRatedLine,
  runTimedWorkAt,
  saoPaulo,
  setHighestCount,
} from '@/tests/test-support/bills';
import { moduleCalls, stateOf } from '@/tests/test-support/church-modules';
import { buildPrice, LAUNCHED_AT } from '@/tests/test-support/price-table';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

const day = (value: string) => parseCalendarDay({ value });

const CHURCH = 'b2222222-2222-4222-8222-222222222222';
const SLUG = 'bills-b';
const ADMIN = `${SLUG}-admin`;
const OWNER = `${SLUG}-owner`;

let server: UserHeaderApp;
const reporter = new RecordingErrorReporter();
const { turn, change, cancel } = moduleCalls(() => server);
const at = (wallClock: string) =>
  setTestClock({ instant: saoPaulo(wallClock) });
const tick = (wallClock: string) => runTimedWorkAt(server, saoPaulo(wallClock));

const REFUSED = [
  409,
  'BILL_PRICE_MISSING',
  'Falta um preço para calcular a fatura. Avisamos a equipe; tente de novo mais tarde.',
];
const refusalOf = (res: Awaited<ReturnType<UserHeaderApp['call']>>) => [
  res.statusCode,
  res.json().error,
  res.json().message,
];

/** The reports written since the last call, emptied. */
const reportsSinceLast = () => reporter.reports.splice(0);
const PRICE_MISSING_REPORT = {
  error: expect.any(BillPriceMissingError),
  churchId: CHURCH,
  tags: { [BILL_MONTH_TAG]: '2027-04-01' },
};

const kidsRow = async () =>
  (
    await db
      .select()
      .from(churchModule)
      .where(
        and(eq(churchModule.churchId, CHURCH), eq(churchModule.module, 'kids')),
      )
  )[0];

/** The made-up second paid Module, priced in every Range. */
async function buildKidsPrices() {
  for (const memberRange of [1, 2, 3, 4, 5, 6]) {
    await buildPrice({
      module: 'kids',
      memberRange,
      priceReais: 30,
      effectiveFrom: LAUNCHED_AT,
    });
  }
}

/**
 * March's highest count is 600 (501–1,000) and Volunteer Scheduling has no
 * price there: April's Bill can't be issued while Scheduling is charged.
 */
async function buildMissingRange3({
  trialStartDay,
}: {
  trialStartDay: CalendarDay;
}) {
  await buildBillChurch({ id: CHURCH, slug: SLUG, trialStartDay });
  await setHighestCount({
    churchId: CHURCH,
    month: day('2027-02-01'),
    count: 212,
  });
  await setHighestCount({
    churchId: CHURCH,
    month: day('2027-03-01'),
    count: 600,
  });
  await dropPrice({ memberRange: 3 });
}

beforeAll(async () => {
  server = await startUserHeaderApp({
    errorReporter: reporter,
    switchableModules: ['scheduling', 'kids'],
  });
});

afterAll(async () => {
  await server.app.close();
});

beforeEach(async () => {
  await truncateAll();
  await buildPrices();
  await buildKidsPrices();
  reporter.reports.length = 0;
});

afterEach(() => {
  resetClock();
});

describe('a price missing for the month’s Bill', () => {
  it('refuses a turn-on and a turn-off request, changes nothing, and reports each', async () => {
    await buildMissingRange3({ trialStartDay: day('2026-01-01') });
    const before = await stateOf(CHURCH);
    at('2027-04-10 12:00');

    const turnOn = await change({
      as: ADMIN,
      church: CHURCH,
      changes: [{ module: 'kids', isOn: true }],
    });
    expect(refusalOf(turnOn)).toEqual(REFUSED);
    expect(await kidsRow()).toBeUndefined();
    expect(reportsSinceLast()).toEqual([PRICE_MISSING_REPORT]);

    const turnOff = await turn({ as: ADMIN, church: CHURCH, isOn: false });
    expect(refusalOf(turnOff)).toEqual(REFUSED);
    expect(await stateOf(CHURCH)).toEqual(before);
    expect(reportsSinceLast()).toEqual([PRICE_MISSING_REPORT]);

    expect(await billedMonthsOf(CHURCH)).toEqual([]);
  });

  it('refuses a cancel and leaves the turn-off waiting, then applies it once the price exists', async () => {
    // Costs money from 15/03; the turn-off asked on 20/03 waits for 1/04.
    await buildMissingRange3({ trialStartDay: day('2027-02-13') });
    at('2027-03-20 12:00');
    expect(
      (await turn({ as: ADMIN, church: CHURCH, isOn: false })).statusCode,
    ).toBe(200);
    const waiting = await stateOf(CHURCH);
    expect(waiting?.offAppliesNotBefore).toEqual(
      toDate({ instant: saoPaulo('2027-04-01 00:00') }),
    );
    reportsSinceLast();

    // modules.apply-turn-offs, then billing.issue-bills: each one reports.
    await tick('2027-04-01 00:00');
    expect(await stateOf(CHURCH)).toEqual(waiting);
    expect(reportsSinceLast()).toEqual([
      PRICE_MISSING_REPORT,
      PRICE_MISSING_REPORT,
    ]);

    at('2027-04-01 10:00');
    const cancelled = await cancel({ as: ADMIN, church: CHURCH });
    expect(refusalOf(cancelled)).toEqual(REFUSED);
    expect(await stateOf(CHURCH)).toEqual(waiting);
    expect(reportsSinceLast()).toEqual([PRICE_MISSING_REPORT]);
    expect(await billFor(CHURCH, day('2027-04-01'))).toBeUndefined();

    await buildPrice({
      memberRange: 3,
      priceReais: 139,
      effectiveFrom: LAUNCHED_AT,
    });
    await tick('2027-04-02 00:00');

    expect((await stateOf(CHURCH))?.isOn).toBe(false);
    expect(reportsSinceLast()).toEqual([]);
    // R$ 139 × 17/31 = 7622,58 → 7623, issued on 2/04 and due on 11/04.
    expect(await billFor(CHURCH, day('2027-04-01'))).toEqual({
      month: '2027-04-01',
      status: 'unpaid',
      dueOn: '2027-04-11',
      memberCount: 600,
      memberRange: 3,
      totalCentavos: 7623,
      payerLegalName: null,
      lines: [
        proRatedLine(day('2027-03-15'), day('2027-03-31'), 17, 7623, 139),
      ],
    });
  });
});

describe('a price missing for the next Bill', () => {
  it('answers previewNextBill with BILL_PRICE_MISSING and one report, inventing no line', async () => {
    // Paying, April's Bill issued; April's highest count is 600, unpriced.
    await buildBillChurch({
      id: CHURCH,
      slug: SLUG,
      trialStartDay: day('2026-01-01'),
    });
    await tick('2027-04-01 00:00');
    await setHighestCount({
      churchId: CHURCH,
      month: day('2027-04-01'),
      count: 600,
    });
    await dropPrice({ memberRange: 3 });
    reportsSinceLast();
    at('2027-04-15 12:00');

    const res = await server.call({
      as: OWNER,
      church: CHURCH,
      method: 'POST',
      path: '/church-settings/modules/next-bill',
      payload: { changes: [] },
    });

    expect(refusalOf(res)).toEqual(REFUSED);
    expect(reportsSinceLast()).toEqual([
      { ...PRICE_MISSING_REPORT, tags: { [BILL_MONTH_TAG]: '2027-05-01' } },
    ]);
  });
});

describe('Q3: the first Billing Profile saved', () => {
  const save = (legalName: string) =>
    server.call({
      as: OWNER,
      church: CHURCH,
      method: 'PUT',
      path: '/billing/profile',
      payload: {
        legalName,
        documentType: 'cnpj',
        document: '11.222.333/0001-81',
        email: 'tesouraria@semente.test',
        address: {
          street: 'Rua das Flores',
          number: '120',
          complement: null,
          bairro: 'Centro',
          city: 'Campinas',
          uf: 'SP',
          cep: '13010-001',
        },
      },
    });

  it('becomes the payer of an unpaid Bill that had none, and never of one that had one', async () => {
    await buildBillChurch({
      id: CHURCH,
      slug: SLUG,
      trialStartDay: day('2026-01-01'),
    });
    await tick('2027-04-01 00:00');
    expect(
      (await billFor(CHURCH, day('2027-04-01')))?.payerLegalName,
    ).toBeNull();

    at('2027-04-15 12:00');
    expect((await save('Igreja Semente')).statusCode).toBe(200);
    expect((await billFor(CHURCH, day('2027-04-01')))?.payerLegalName).toBe(
      'Igreja Semente',
    );

    await tick('2027-05-01 00:00');
    at('2027-05-05 12:00');
    expect((await save('Igreja Semente do Brasil')).statusCode).toBe(200);

    expect(
      (await billsOf(CHURCH)).map(({ month, payerLegalName, dueOn }) => ({
        month,
        payerLegalName,
        dueOn,
      })),
    ).toEqual([
      {
        month: '2027-04-01',
        payerLegalName: 'Igreja Semente',
        dueOn: '2027-04-10',
      },
      {
        month: '2027-05-01',
        payerLegalName: 'Igreja Semente',
        dueOn: '2027-05-10',
      },
    ]);
  });
});

import { bill as billTable } from '@church/db';
import {
  parseCalendarDay,
  resetClock,
  setTestClock,
  toDate,
} from '@lunalabs/time';
import { and, eq, isNotNull } from 'drizzle-orm';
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
  buildIssueBillsJob,
  buildPrices,
  dropPrice,
  fullLine,
  payUnpaidBills,
  proRatedLine,
  runTimedWorkAt,
  saoPaulo,
  setHighestCount,
} from '@/tests/test-support/bills';
import { moduleCalls, stateOf } from '@/tests/test-support/church-modules';
import { buildPrice } from '@/tests/test-support/price-table';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

const day = (value: string) => parseCalendarDay({ value });

// Every amount below is worked by hand in the ticket's amounts sheet (spec
// #1551, ticket #1787), Range 151–500 at R$ 99 unless a test says otherwise.

const CHURCH = 'b1111111-1111-4111-8111-111111111111';
const SLUG = 'bills-a';
const ADMIN = `${SLUG}-admin`;
const OWNER = `${SLUG}-owner`;

let server: UserHeaderApp;
const reporter = new RecordingErrorReporter();
const { turn, cancel } = moduleCalls(() => server);
const turnOff = () => turn({ as: ADMIN, church: CHURCH, isOn: false });
const turnOn = () => turn({ as: ADMIN, church: CHURCH, isOn: true });
const cancelTurnOff = () => cancel({ as: ADMIN, church: CHURCH });
const at = (wallClock: string) =>
  setTestClock({ instant: saoPaulo(wallClock) });
const tick = (wallClock: string) => runTimedWorkAt(server, saoPaulo(wallClock));
const preview = () =>
  server.call({
    as: OWNER,
    church: CHURCH,
    method: 'POST',
    path: '/church-settings/modules/next-bill',
    payload: { changes: [] },
  });

/** The months' highest counts: 212, in 151–500. */
async function countsOf212() {
  for (const month of [
    day('2027-01-01'),
    day('2027-02-01'),
    day('2027-03-01'),
    day('2027-04-01'),
    day('2027-05-01'),
  ]) {
    await setHighestCount({ churchId: CHURCH, month, count: 212 });
  }
}

/** Trial 13/02 to 14/03: Volunteer Scheduling costs money from 15/03. */
async function buildChargeableFromMarch15() {
  await buildBillChurch({
    id: CHURCH,
    slug: SLUG,
    trialStartDay: day('2027-02-13'),
  });
  await countsOf212();
}

/** Trial over in January 2026: paying for every month here. */
async function buildPaying() {
  await buildBillChurch({
    id: CHURCH,
    slug: SLUG,
    trialStartDay: day('2026-01-01'),
  });
  await countsOf212();
}

const bill = (
  month: string,
  totalCentavos: number,
  lines: unknown[],
  dueOn = `${month.slice(0, 8)}10`,
) => ({
  month,
  status: totalCentavos === 0 ? 'nothing-to-pay' : 'unpaid',
  dueOn,
  memberCount: 212,
  memberRange: 2,
  totalCentavos,
  payerLegalName: null,
  lines,
});

beforeAll(async () => {
  server = await startUserHeaderApp({ errorReporter: reporter });
});

afterAll(async () => {
  await server.app.close();
});

beforeEach(async () => {
  await truncateAll();
  await buildPrices();
  reporter.reports.length = 0;
});

afterEach(() => {
  resetClock();
});

describe('case a: chargeable from 15/03, turned off at the month’s end', () => {
  it('the turn-off applied at 00:00 on 1/04 first issues April’s Bill with 15–31/03 on it', async () => {
    await buildChargeableFromMarch15();
    await tick('2027-03-01 00:00');
    at('2027-03-20 12:00');
    expect((await turnOff()).statusCode).toBe(200);

    await tick('2027-04-01 00:00');

    expect((await stateOf(CHURCH))?.isOn).toBe(false);
    // R$ 99 × 17/31 = 5429,03 → 5429. March's Bill: the Trial was on, R$ 0.
    expect(await billsOf(CHURCH)).toEqual([
      bill('2027-03-01', 0, []),
      bill('2027-04-01', 5429, [
        proRatedLine(day('2027-03-15'), day('2027-03-31'), 17, 5429),
      ]),
    ]);
  });
});

describe('case b: turned on again at 00:05 on 1/04', () => {
  it('finds April’s Bill already issued with March’s part, and May charges all of April', async () => {
    await buildChargeableFromMarch15();
    await tick('2027-03-01 00:00');
    at('2027-03-20 12:00');
    await turnOff();
    await tick('2027-04-01 00:00');
    at('2027-04-01 00:05');

    expect((await turnOn()).statusCode).toBe(200);
    expect(await billFor(CHURCH, day('2027-04-01'))).toEqual(
      bill('2027-04-01', 5429, [
        proRatedLine(day('2027-03-15'), day('2027-03-31'), 17, 5429),
      ]),
    );

    await tick('2027-05-01 00:00');
    // April's Bill covers no day of April: 30/30 × R$ 99, then all of May.
    expect(await billFor(CHURCH, day('2027-05-01'))).toEqual(
      bill('2027-05-01', 19800, [
        proRatedLine(day('2027-04-01'), day('2027-04-30'), 30, 9900),
        fullLine(day('2027-05-01'), day('2027-05-31'), 31),
      ]),
    );
  });
});

describe('case c: the server is down across midnight until 10:00 on 2/04', () => {
  it.each([
    [
      'billing.issue-bills',
      async () => {
        at('2027-04-02 10:00');
        await buildIssueBillsJob().run();
        await tick('2027-04-02 10:00');
      },
      false,
    ],
    ['modules.apply-turn-offs', () => tick('2027-04-02 10:00'), false],
    [
      'a person’s cancel at 10:00 on 2/04',
      async () => {
        at('2027-04-02 10:00');
        expect((await cancelTurnOff()).statusCode).toBe(204);
        await tick('2027-04-02 10:00');
      },
      true,
    ],
  ])('issues the same Bill when %s runs first, due on 11/04', async (_, runFirst, isOn) => {
    await buildChargeableFromMarch15();
    await tick('2027-03-01 00:00');
    at('2027-03-20 12:00');
    await turnOff();

    await runFirst();

    // Issued on 2/04: due on the later of 10/04 and 2/04 + 9.
    expect(await billFor(CHURCH, day('2027-04-01'))).toEqual(
      bill(
        '2027-04-01',
        5429,
        [proRatedLine(day('2027-03-15'), day('2027-03-31'), 17, 5429)],
        '2027-04-11',
      ),
    );
    expect((await stateOf(CHURCH))?.isOn).toBe(isOn);
  });
});

describe('case d: a waiting turn-off cancelled at 00:30 on 1/04', () => {
  it('leaves April’s Bill with no April line, and May’s Bill charges all of April', async () => {
    await buildPaying();
    await tick('2027-03-01 00:00');
    at('2027-03-20 12:00');
    await turnOff();
    at('2027-04-01 00:30');

    expect((await cancelTurnOff()).statusCode).toBe(204);
    // The turn-off still waited at 23:59:59.999 on 31/03: no full line.
    expect(await billFor(CHURCH, day('2027-04-01'))).toEqual(
      bill('2027-04-01', 0, []),
    );

    await tick('2027-05-01 00:00');
    expect(await billFor(CHURCH, day('2027-05-01'))).toEqual(
      bill('2027-05-01', 19800, [
        proRatedLine(day('2027-04-01'), day('2027-04-30'), 30, 9900),
        fullLine(day('2027-05-01'), day('2027-05-31'), 31),
      ]),
    );
  });
});

describe('the controls', () => {
  it('a turn-off asked on 15/03 and cancelled on 20/03 leaves April’s Bill at the full R$ 99', async () => {
    await buildPaying();
    await tick('2027-03-01 00:00');
    at('2027-03-15 12:00');
    await turnOff();
    at('2027-03-20 12:00');
    await cancelTurnOff();

    await tick('2027-04-01 00:00');

    expect(await billsOf(CHURCH)).toEqual([
      bill(day('2027-03-01'), 9900, [
        fullLine(day('2027-03-01'), day('2027-03-31'), 31),
      ]),
      bill(day('2027-04-01'), 9900, [
        fullLine(day('2027-04-01'), day('2027-04-30'), 30),
      ]),
    ]);
  });

  describe('case 9: turned on again on 1/03 at 09:00, after March was settled with no Bill', () => {
    async function buildCase9() {
      // Trial 30/01 to 28/02, turned off inside it on 20/02.
      await buildBillChurch({
        id: CHURCH,
        slug: SLUG,
        trialStartDay: day('2027-01-30'),
      });
      await countsOf212();
      at('2027-02-20 12:00');
      expect((await turnOff()).statusCode).toBe(200);
      await tick('2027-03-01 00:00');
      at('2027-03-01 09:00');
      expect((await turnOn()).statusCode).toBe(200);
    }

    it('charges all of March on April’s Bill, then May’s Bill is R$ 99 only', async () => {
      await buildCase9();
      // February's Bill came first, before the turn-off inside the Trial.
      expect(await billedMonthsOf(CHURCH)).toEqual([
        { month: '2027-02-01', hasBill: true },
        { month: '2027-03-01', hasBill: false },
      ]);

      await tick('2027-04-01 00:00');
      expect(await billFor(CHURCH, day('2027-04-01'))).toEqual(
        bill('2027-04-01', 19800, [
          proRatedLine(day('2027-03-01'), day('2027-03-31'), 31, 9900),
          fullLine(day('2027-04-01'), day('2027-04-30'), 30),
        ]),
      );

      await tick('2027-05-01 00:00');
      expect(await billFor(CHURCH, day('2027-05-01'))).toEqual(
        bill(day('2027-05-01'), 9900, [
          fullLine(day('2027-05-01'), day('2027-05-31'), 31),
        ]),
      );
    });

    it('previews on 15/03 exactly the Bill issued on 1/04', async () => {
      await buildCase9();
      at('2027-03-15 12:00');
      const previewed = (await preview()).json();

      await tick('2027-04-01 00:00');
      const issued = await billFor(CHURCH, day('2027-04-01'));

      expect(previewed.totalCentavos).toBe(19800);
      expect(previewed.totalCentavos).toBe(issued?.totalCentavos);
      expect(previewed.dueOn).toBe(issued?.dueOn);
      expect(previewed.lines).toEqual(
        issued?.lines.map(
          ({ module, kind, days, unitPriceReais, amountCentavos }) => ({
            module,
            kind,
            days,
            unitPriceReais,
            amountCentavos,
          }),
        ),
      );
    });
  });
});

describe('billing.issue-bills', () => {
  it('gives a Church created on 10/03 no Bill for March, and April’s from its Trial', async () => {
    await buildBillChurch({
      id: CHURCH,
      slug: SLUG,
      trialStartDay: day('2027-03-10'),
      createdAt: toDate({ instant: saoPaulo('2027-03-10 12:00') }),
    });
    await countsOf212();
    at('2027-03-15 12:00');
    await buildIssueBillsJob().run();
    expect(await billedMonthsOf(CHURCH)).toEqual([]);

    await tick('2027-04-01 00:00');

    // Its Trial runs to 08/04: a paid Module on, R$ 0 (Kit's answer 1).
    expect(await billedMonthsOf(CHURCH)).toEqual([
      { month: '2027-04-01', hasBill: true },
    ]);
    expect(await billsOf(CHURCH)).toEqual([bill('2027-04-01', 0, [])]);
  });

  it('counts the members live for a Church created at 22:00 on 31/03 that changes its Modules on 1/04', async () => {
    await buildBillChurch({
      id: CHURCH,
      slug: SLUG,
      trialStartDay: day('2027-03-31'),
      createdAt: toDate({ instant: saoPaulo('2027-03-31 22:00') }),
    });
    at('2027-04-01 09:00');

    expect((await turnOff()).statusCode).toBe(200);

    // No count for March: its Owner and its Admin, counted live.
    expect(await billsOf(CHURCH)).toEqual([
      { ...bill('2027-04-01', 0, []), memberCount: 2, memberRange: 1 },
    ]);
  });

  it('issues late on 2/04 at 1/04’s price, due on 11/04', async () => {
    await buildPaying();
    await buildPrice({
      memberRange: 2,
      priceReais: 119,
      effectiveFrom: toDate({ instant: saoPaulo('2027-04-02 00:00') }),
    });

    await tick('2027-04-02 10:00');

    expect(await billFor(CHURCH, day('2027-04-01'))).toEqual(
      bill(
        '2027-04-01',
        9900,
        [fullLine(day('2027-04-01'), day('2027-04-30'), 30)],
        '2027-04-11',
      ),
    );
  });

  it('issues a pro-rated-only Bill for a Module turned on on 10/03 and off on 20/03', async () => {
    await buildPaying();
    at('2027-01-15 12:00');
    await turnOff();
    await payUnpaidBills({ churchId: CHURCH, paidOn: day('2027-01-15') });
    await tick('2027-02-01 00:00');
    expect((await stateOf(CHURCH))?.isOn).toBe(false);
    at('2027-03-10 12:00');
    expect((await turnOn()).statusCode).toBe(200);
    at('2027-03-20 12:00');
    await turnOff();

    await tick('2027-04-01 00:00');

    // R$ 99 × 22/31 = 7025,81 → 7026 half-up (truncation would give 7025).
    expect(await billFor(CHURCH, day('2027-04-01'))).toEqual(
      bill('2027-04-01', 7026, [
        proRatedLine(day('2027-03-10'), day('2027-03-31'), 22, 7026),
      ]),
    );
  });

  it("forgives a Bill below the fake's minimum, keeping its line and total (N1)", async () => {
    await buildPaying();
    at('2027-01-15 12:00');
    await turnOff();
    await payUnpaidBills({ churchId: CHURCH, paidOn: day('2027-01-15') });
    await tick('2027-02-01 00:00');
    at('2027-03-31 09:00');
    expect((await turnOn()).statusCode).toBe(200);
    at('2027-03-31 10:00');
    await turnOff();

    await tick('2027-04-01 00:00');

    // R$ 99 × 1/31 = 319,35 → 319 centavos, under the fake's R$ 5,00.
    expect(await billFor(CHURCH, day('2027-04-01'))).toEqual({
      ...bill('2027-04-01', 319, [
        proRatedLine(day('2027-03-31'), day('2027-03-31'), 1, 319),
      ]),
      status: 'forgiven',
    });
    // April's is the Church's only forgiven Bill: the turn-off's and turn-on's
    // Bills are issued with no reason.
    expect(
      await db
        .select({ month: billTable.month, reason: billTable.forgivenReason })
        .from(billTable)
        .where(
          and(
            eq(billTable.churchId, CHURCH),
            isNotNull(billTable.forgivenReason),
          ),
        ),
    ).toEqual([
      { month: new Date('2027-04-01T00:00:00.000Z'), reason: 'below_minimum' },
    ]);
  });

  it('stores R$ 0 as nothing-to-pay for a paying Module turned off on 15/03', async () => {
    await buildPaying();
    await tick('2027-03-01 00:00');
    at('2027-03-15 12:00');
    await turnOff();

    await tick('2027-04-01 00:00');

    expect(await billFor(CHURCH, day('2027-04-01'))).toEqual(
      bill('2027-04-01', 0, []),
    );
  });

  it('never recalculates a settled month', async () => {
    await buildPaying();
    await tick('2027-04-01 00:00');
    const issued = await billsOf(CHURCH);
    expect(issued).toEqual([
      bill(day('2027-04-01'), 9900, [
        fullLine(day('2027-04-01'), day('2027-04-30'), 30),
      ]),
    ]);

    // A higher count, a new price, the job again and a change of Modules.
    await setHighestCount({
      churchId: CHURCH,
      month: day('2027-03-01'),
      count: 600,
    });
    await buildPrice({
      memberRange: 2,
      priceReais: 150,
      effectiveFrom: toDate({ instant: saoPaulo('2027-03-01 00:00') }),
    });
    at('2027-04-05 12:00');
    await buildIssueBillsJob().run();
    expect((await turnOff()).statusCode).toBe(200);

    expect(await billsOf(CHURCH)).toEqual(issued);
    expect(await billedMonthsOf(CHURCH)).toEqual([
      { month: '2027-04-01', hasBill: true },
    ]);
  });

  it('issues nothing for a Church whose price is missing, and reports it', async () => {
    await buildPaying();
    await setHighestCount({
      churchId: CHURCH,
      month: day('2027-03-01'),
      count: 600,
    });
    await dropPrice({ memberRange: 3 });
    const jobReporter = new RecordingErrorReporter();
    at('2027-04-01 00:00');

    await expect(
      buildIssueBillsJob({ errorReporter: jobReporter }).run(),
    ).rejects.toMatchObject({
      code: 'BILL_PRICE_MISSING',
      module: 'scheduling',
      memberRange: 3,
    });

    expect(await billsOf(CHURCH)).toEqual([]);
    expect(await billedMonthsOf(CHURCH)).toEqual([]);
    expect(jobReporter.reports).toEqual([
      {
        error: expect.any(BillPriceMissingError),
        churchId: CHURCH,
        tags: { [BILL_MONTH_TAG]: '2027-04-01' },
      },
    ]);
  });
});

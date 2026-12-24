import { bill, billedMonth, runtimeConfiguration } from '@church/db';
import { parseCalendarDay, resetClock, setTestClock } from '@lunalabs/time';
import { asc, eq } from 'drizzle-orm';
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
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import {
  buildBillChurch,
  buildPrices,
  saoPaulo,
  setHighestCount,
} from '@/tests/test-support/bills';
import {
  buildPerson,
  moduleCalls,
  stateOf,
  trialsOf,
} from '@/tests/test-support/church-modules';
import { insertDueBill } from '@/tests/test-support/overdue-bills';
import { saveBillingProfile } from '@/tests/test-support/payments';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

const CHURCH = 'c9999999-1552-4999-8999-999999999999';
const SLUG = 'standing';
const OWNER = `${SLUG}-owner`;
const ADMIN = `${SLUG}-admin`;
const FINANCE = `${SLUG}-finance`;
const ADMIN_FINANCE = `${SLUG}-admin-finance`;
const ERROR_LEVEL = 50;

let server: UserHeaderApp;
const { read, change, turn, cancel } = moduleCalls(() => server);
const at = (wallClock: string) =>
  setTestClock({ instant: saoPaulo(wallClock) });
const standingAs = (as: string) =>
  server.call({ as, church: CHURCH, method: 'GET', path: '/billing/standing' });
const payerAttachedAtOf = async (churchId: string) =>
  (
    await db
      .select({ at: bill.payerAttachedAt })
      .from(bill)
      .where(eq(bill.churchId, churchId))
      // list-order: one Bill per month; the month orders them
      .orderBy(asc(bill.month))
  ).map(({ at }) => at);
const turnKidsOn = (as: string) =>
  change({ as, church: CHURCH, changes: [{ module: 'kids', isOn: true }] });

/** January's Bill, due Sun 10/01 with no payer, and January billed: overdue from Thu 14/01. */
async function buildJanuaryBill() {
  const billId = await insertDueBill({
    churchId: CHURCH,
    month: '2027-01-01',
    dueOn: '2027-01-10',
  });
  await db.insert(billedMonth).values({
    churchId: CHURCH,
    month: new Date('2027-01-01T00:00:00.000Z'),
    billId,
    settledAt: new Date('2027-01-01T03:00:00.000Z'),
  });
  return billId;
}

beforeAll(async () => {
  server = await startUserHeaderApp({
    switchableModules: ['scheduling', 'kids'],
  });
});

afterAll(async () => {
  await server.app.close();
});

beforeEach(async () => {
  await truncateAll();
  await buildPrices();
  await buildBillChurch({
    id: CHURCH,
    slug: SLUG,
    trialStartDay: parseCalendarDay({ value: '2026-11-01' }),
  });
  await buildPerson({ key: FINANCE, church: CHURCH, roles: ['finance'] });
  await setHighestCount({
    churchId: CHURCH,
    month: parseCalendarDay({ value: '2026-12-01' }),
    count: 200,
  });
  await db
    .insert(runtimeConfiguration)
    .values({ code: 'billing_grace_period_days', value: 15 });
  server.logLines.length = 0;
});

afterEach(() => {
  resetClock();
});

describe('GET /billing/standing', () => {
  it('answers the overdue Bill and its dates to the Owner and Finance', async () => {
    const billId = await buildJanuaryBill();
    at('2027-01-14 09:00');

    for (const as of [OWNER, FINANCE]) {
      const res = await standingAs(as);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({
        overdueBills: [
          {
            billId,
            month: '2027-01-01',
            amountCentavos: 9900,
            dueOn: '2027-01-10',
            daysLate: 4,
            firstNoticeOn: '2027-01-14',
            reminderOn: '2027-01-17',
            lastNoticeOn: '2027-01-22',
            lockOn: '2027-01-25',
          },
        ],
        nothingToLock: false,
        lockedModulesOffOn: '2027-02-01',
      });
    }
  });

  it('answers nothing overdue on the last clearing day', async () => {
    await buildJanuaryBill();
    at('2027-01-13 23:59');

    expect((await standingAs(OWNER)).json()).toEqual({
      overdueBills: [],
      nothingToLock: false,
      lockedModulesOffOn: null,
    });
  });

  it('refuses an Admin who is not Finance', async () => {
    await buildJanuaryBill();
    at('2027-01-14 09:00');

    expect((await standingAs(ADMIN)).statusCode).toBe(403);
  });

  it('logs one error, without the value, for an invalid Grace Period and uses 15', async () => {
    await db.update(runtimeConfiguration).set({ value: 'x' });
    await buildJanuaryBill();
    at('2027-01-14 09:00');

    const res = await standingAs(OWNER);

    expect(res.json().overdueBills[0].lockOn).toBe('2027-01-25');
    const errors = server.logLines.filter(({ level }) => level === ERROR_LEVEL);
    expect(errors.map(({ msg }) => msg)).toEqual([
      '[Billing] billing_grace_period_days is not a whole number of days from 15 to 60; using 15',
    ]);
  });
});

describe('turning a Module on while a Bill is overdue', () => {
  it('refuses the Owner with BILL_OVERDUE, keeping the Module off and starting no Trial', async () => {
    await buildJanuaryBill();
    at('2027-01-14 09:00');
    const trialsBefore = await trialsOf(CHURCH);

    const res = await turnKidsOn(OWNER);

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({
      error: 'BILL_OVERDUE',
      message:
        'Há uma fatura atrasada. Quando ela for paga, você pode ligar módulos de novo.',
    });
    expect(await trialsOf(CHURCH)).toEqual(trialsBefore);
    expect(
      (await read({ as: OWNER, church: CHURCH })).json().modules,
    ).toContainEqual(expect.objectContaining({ module: 'kids', isOn: false }));
  });

  it('refuses an Admin with MODULE_TURN_ON_BLOCKED and no word about money, changing nothing', async () => {
    await buildJanuaryBill();
    at('2027-01-14 09:00');
    const trialsBefore = await trialsOf(CHURCH);

    const res = await turnKidsOn(ADMIN);

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({
      error: 'MODULE_TURN_ON_BLOCKED',
      message:
        'Não dá para ligar módulos agora. Fale com o Responsável pela igreja.',
    });
    expect(res.body).not.toMatch(/fatura|atrasad|pag|R\$|overdue|bill/i);
    expect(await trialsOf(CHURCH)).toEqual(trialsBefore);
    expect(
      (await read({ as: ADMIN, church: CHURCH })).json().modules,
    ).toContainEqual(expect.objectContaining({ module: 'kids', isOn: false }));
  });

  it('refuses an Admin who is Finance too with BILL_OVERDUE', async () => {
    await buildPerson({
      key: ADMIN_FINANCE,
      church: CHURCH,
      roles: ['admin', 'finance'],
    });
    await buildJanuaryBill();
    at('2027-01-14 09:00');
    const trialsBefore = await trialsOf(CHURCH);

    const res = await turnKidsOn(ADMIN_FINANCE);

    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe('BILL_OVERDUE');
    expect(await trialsOf(CHURCH)).toEqual(trialsBefore);
  });

  it('answers turnOnBlocked with no reason, and false once nothing is overdue', async () => {
    await buildJanuaryBill();
    at('2027-01-13 23:59');
    expect(
      (await read({ as: ADMIN, church: CHURCH })).json().turnOnBlocked,
    ).toBe(false);

    at('2027-01-14 00:00');
    const body = (await read({ as: ADMIN, church: CHURCH })).json();
    expect(body.turnOnBlocked).toBe(true);
    // A neutral flag: the body names no overdue Bill to an Admin.
    expect(JSON.stringify(body)).not.toMatch(/overdue|fatura|atrasad/i);
  });

  it('stays blocked, with the same Lock day, after an overdue Church saves its Billing Profile', async () => {
    await buildJanuaryBill();
    at('2027-01-14 09:00');

    await saveBillingProfile({ server, as: OWNER, church: CHURCH });

    expect(
      (await read({ as: OWNER, church: CHURCH })).json().turnOnBlocked,
    ).toBe(true);
    expect((await standingAs(OWNER)).json().overdueBills).toEqual([
      expect.objectContaining({ daysLate: 4, lockOn: '2027-01-25' }),
    ]);
    expect(await payerAttachedAtOf(CHURCH)).toEqual([
      new Date(saoPaulo('2027-01-14 09:00')),
    ]);
  });

  it('still turns a Module off and cancels the turn-off while overdue', async () => {
    await buildJanuaryBill();
    at('2027-01-14 09:00');
    const before = await stateOf(CHURCH);

    expect(
      (await turn({ as: OWNER, church: CHURCH, isOn: false })).statusCode,
    ).toBe(200);
    expect((await cancel({ as: OWNER, church: CHURCH })).statusCode).toBe(204);
    expect((await stateOf(CHURCH))?.isOn).toBe(before?.isOn);
  });
});

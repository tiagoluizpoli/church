import { churchModule, member } from '@church/db';
import {
  parseCalendarDay,
  resetClock,
  setTestClock,
  toDate,
} from '@lunalabs/time';
import { eq } from 'drizzle-orm';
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
  payUnpaidBills,
  runTimedWorkAt,
  saoPaulo,
  setHighestCount,
} from '@/tests/test-support/bills';
import { buildPerson, moduleCalls } from '@/tests/test-support/church-modules';
import {
  COURTESY_REASON,
  courtesyCommands,
  courtesyEmails,
  operator,
  queued,
} from '@/tests/test-support/courtesy';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

// Spec #1554, table C: the notices under a Courtesy, 2027 in São Paulo.
// Volunteer Scheduling costs R$ 50 in 0–150 and R$ 99 in 151–500.

const day = (value: string) => parseCalendarDay({ value });
const CHURCH = 'c0022222-2222-4222-8222-222222222222';
const SLUG = 'cortesia-avisos';
const OWNER = `${SLUG}-owner`;
const FIN = `${SLUG}-fin`;

let server: UserHeaderApp;
const { turn } = moduleCalls(() => server);
const { grant } = courtesyCommands(SLUG);
const at = (wallClock: string) =>
  setTestClock({ instant: saoPaulo(wallClock) });
const tick = (wallClock: string) => runTimedWorkAt(server, saoPaulo(wallClock));
const month = (number: number) =>
  day(`2027-${String(number).padStart(2, '0')}-01`);

/** Paying since 2026 with 140 members, March's Bill paid: nothing owed. */
async function buildPaying() {
  await buildBillChurch({
    id: CHURCH,
    slug: SLUG,
    trialStartDay: day('2026-01-01'),
  });
  await buildPerson({ key: FIN, church: CHURCH, roles: ['finance'] });
  for (let number = 1; number <= 12; number += 1) {
    await setHighestCount({
      churchId: CHURCH,
      month: month(number),
      count: 140,
    });
  }
  await tick('2027-03-01 00:05');
  await payUnpaidBills({ churchId: CHURCH, paidOn: day('2027-03-02') });
}

/** This month's count reaches 151 at `wallClock`, a member joining then. */
async function reaches151(wallClock: string) {
  const joinedAt = saoPaulo(wallClock);
  await setHighestCount({
    churchId: CHURCH,
    month: month(Number(wallClock.slice(5, 7))),
    count: 151,
  });
  const key = `${SLUG}-joined-${wallClock.slice(5, 10)}`;
  await buildPerson({ key, church: CHURCH });
  await db
    .update(member)
    .set({ createdAt: toDate({ instant: joinedAt }) })
    .where(eq(member.userId, key));
  await tick(wallClock.replace(/\d\d:\d\d$/, '12:00'));
}

/** "Crossed" to 151–500, by bell to the Owner and Finance: R$ 99 now, R$ 50 before. */
const crossedTo151 = [OWNER, FIN].map((to) => ({
  to,
  data: expect.objectContaining({
    memberCount: 151,
    memberRange: { from: 151, upTo: 500 },
    previousRange: { from: 0, upTo: 150 },
    modules: [{ module: 'scheduling', priceReais: 99, previousPriceReais: 50 }],
  }),
}));

const endingNotice = async () =>
  (await queued('courtesy_ending')).find(({ to }) => to === OWNER)?.data;

const profileAlertHidden = async () => {
  const res = await server.call({
    as: OWNER,
    church: CHURCH,
    method: 'GET',
    path: '/billing/profile',
  });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().courtesyHidesAlert;
};

const announce = (...flags: string[]) =>
  operator(...flags, '--environment', 'staging', '--reason', COURTESY_REASON);

beforeAll(async () => {
  server = await startUserHeaderApp();
});

afterAll(async () => {
  await server.app.close();
});

beforeEach(async () => {
  await truncateAll();
  await buildPrices();
  at('2027-02-01 00:00');
  await operator('setup-identity', '--environment', 'staging');
  await buildPaying();
});

afterEach(() => {
  resetClock();
});

describe('the Member Range notices under a Courtesy', () => {
  it('says nothing of a Range crossed before the ending notice', async () => {
    at('2027-03-31 23:00');
    await grant('2027-06-30');
    await reaches151('2027-04-20 10:00');
    expect(await queued('member_range_crossed')).toEqual([]);
  });

  it('says a Range was crossed after the ending notice, as without one', async () => {
    at('2027-03-31 23:00');
    await grant('2027-06-30');
    await tick('2027-05-31 08:00');
    await reaches151('2027-06-10 10:00');
    expect(await queued('member_range_crossed')).toEqual(
      expect.arrayContaining(crossedTo151),
    );
    expect(await queued('member_range_crossed')).toHaveLength(2);
  });

  it('says it once the ending notice went, with the price the Bills come back at', async () => {
    at('2027-03-31 23:00');
    await grant('2027-05-15');
    await tick('2027-04-15 08:00');
    expect(await endingNotice()).toMatchObject({
      modules: [{ module: 'scheduling', priceReais: 50 }],
    });
    await reaches151('2027-04-20 10:00');
    expect(await queued('member_range_crossed')).toEqual(
      expect.arrayContaining(crossedTo151),
    );
    expect(await queued('member_range_crossed')).toHaveLength(2);
  });
});

describe('the Member Range notices priced at the first Bill', () => {
  // Free until Sat 15/05: May is free, so the first Bill is 01/06, and a price
  // in effect from 01/06 is the one it charges.
  it('quotes the price in effect on 01/06, not on the free 01/05', async () => {
    at('2027-03-31 23:00');
    await grant('2027-05-15');
    await tick('2027-04-15 08:00');
    at('2027-04-16 10:00');
    await announce(
      'set-price',
      '--module',
      'scheduling',
      '--range',
      '2',
      '--reais',
      '119',
      '--effective-from',
      '2027-06-01T03:00:00.000Z',
    );
    await reaches151('2027-04-20 10:00');

    expect(await queued('member_range_crossed')).toEqual(
      expect.arrayContaining(
        [OWNER, FIN].map((to) => ({
          to,
          data: expect.objectContaining({
            modules: [
              { module: 'scheduling', priceReais: 119, previousPriceReais: 50 },
            ],
          }),
        })),
      ),
    );
    expect(await queued('member_range_crossed')).toHaveLength(2);
  });
});

it("hides getBilling's Range alerts until the ending notice, as the notices wait", async () => {
  at('2027-03-31 23:00');
  await grant('2027-06-30');
  await setHighestCount({ churchId: CHURCH, month: month(5), count: 151 });
  const alerts = async () => {
    const res = await server.call({
      as: OWNER,
      church: CHURCH,
      method: 'GET',
      path: '/billing',
    });
    expect(res.statusCode, res.body).toBe(200);
    return res.json().alerts;
  };
  at('2027-05-10 10:00');
  expect(await alerts()).toEqual([]);

  await tick('2027-05-31 08:00');
  expect(await alerts()).not.toEqual([]);

  // Near the next Range too, nothing about money while the Courtesy lasts.
  await setHighestCount({ churchId: CHURCH, month: month(5), count: 460 });
  expect(await alerts()).toContainEqual({
    kind: 'approaching',
    nextRange: { from: 501, upTo: 1000 },
    modules: [],
  });
});

describe('the price and Terms notices under a Courtesy', () => {
  it('tells nothing of a price whose first Bill is free, and the ending notice names it', async () => {
    at('2027-03-31 23:00');
    await grant('2027-06-30');
    at('2027-04-05 10:00');
    await announce(
      'set-price',
      '--module',
      'scheduling',
      '--range',
      '1',
      '--reais',
      '109',
      '--effective-from',
      saoPaulo('2027-06-01 00:00'),
    );
    expect(await queued('price_change')).toEqual([]);

    await tick('2027-05-31 08:00');
    expect(await endingNotice()).toMatchObject({
      modules: [{ module: 'scheduling', priceReais: 109 }],
    });
  });

  it('tells a price whose first Bill comes after the Courtesy, as without one', async () => {
    at('2027-03-31 23:00');
    await grant('2027-06-30');
    at('2027-06-20 10:00');
    await announce(
      'set-price',
      '--module',
      'scheduling',
      '--range',
      '1',
      '--reais',
      '109',
      '--effective-from',
      saoPaulo('2027-08-01 00:00'),
    );
    expect(await queued('price_change')).toHaveLength(2);
  });

  it('tells new Terms, as without one', async () => {
    at('2027-03-31 23:00');
    await grant('2027-06-30');
    at('2027-04-05 10:00');
    await announce(
      'announce-terms',
      '--version',
      '2',
      '--effective-from',
      saoPaulo('2027-05-10 00:00'),
    );
    expect(await queued('terms_version')).not.toEqual([]);
  });
});

describe("the ending notice's Modules", () => {
  it('leaves out one asked off on Thu 20/05: it is off on 01/06, before the first Bill', async () => {
    at('2027-03-31 23:00');
    await grant('2027-06-30');
    at('2027-05-20 10:00');
    expect(
      (await turn({ as: OWNER, church: CHURCH, isOn: false })).statusCode,
    ).toBe(200);

    await tick('2027-05-31 08:00');
    expect(await endingNotice()).toMatchObject({ modules: [] });
  });

  it('keeps a locked one with no turn-off waiting', async () => {
    at('2027-03-31 23:00');
    await grant('2027-06-30');
    await db
      .update(churchModule)
      .set({ lockedSince: toDate({ instant: saoPaulo('2027-05-20 00:00') }) })
      .where(eq(churchModule.churchId, CHURCH));

    await tick('2027-05-31 08:00');
    expect(await endingNotice()).toMatchObject({
      modules: [{ module: 'scheduling', priceReais: 50 }],
    });
  });
});

describe('the Billing Profile alert and the ending notice', () => {
  it('hides the alert until the ending notice, which asks for the profile', async () => {
    at('2027-03-31 23:00');
    expect(await profileAlertHidden()).toBe(false);
    await grant('2027-06-30');
    at('2027-05-10 10:00');
    expect(await profileAlertHidden()).toBe(true);

    await tick('2027-05-31 08:00');
    expect(await profileAlertHidden()).toBe(false);
    expect(await endingNotice()).toMatchObject({ hasBillingProfile: false });
  });

  it('names no price with no paid Module on', async () => {
    at('2027-03-20 10:00');
    await turn({ as: OWNER, church: CHURCH, isOn: false });
    await tick('2027-04-01 00:05');
    at('2027-04-20 10:00');
    await grant('2027-06-30');

    await tick('2027-05-31 08:00');
    expect(await endingNotice()).toMatchObject({
      modules: [],
      hasBillingProfile: false,
    });
    const sent = await courtesyEmails(server);
    expect(sent).toHaveLength(2);
    for (const { subject, text } of sent) {
      expect(subject).toBe('A cortesia da igreja termina em 30/06/2027');
      expect(text).toContain(
        'Nenhum módulo pago está ligado, então nada será cobrado.',
      );
      expect(text).toContain('Adicione os dados de cobrança.');
      expect(text).not.toContain('R$');
    }
  });
});

import { appConfig } from '@church/app-config';
import {
  accessGrant,
  churchModule,
  member,
  memberCount,
  outboxMessage,
  termsAcceptance,
  termsVersion,
} from '@church/db';
import { m } from '@church/i18n/messages';
import {
  type Instant,
  millisecondsBetween,
  parseInstant,
  resetClock,
  setTestClock,
  toDate,
} from '@lunalabs/time';
import { and, eq, sql } from 'drizzle-orm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { notificationNamedFields } from '@/main/di/notification-kinds';
import { NotifyTrialEndingJob } from '@/modules/billing/application/notify-trial-ending-job';
import { billingNotificationRequestDataSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import { DrizzleBillingAudienceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-billing-audience.repository';
import { DrizzleCourtesyRepository } from '@/modules/billing/infrastructure/repositories/drizzle-courtesy.repository';
import { DrizzleModuleTrialRepository } from '@/modules/billing/infrastructure/repositories/drizzle-module-trial.repository';
import { DrizzlePriceTableRepository } from '@/modules/billing/infrastructure/repositories/drizzle-price-table.repository';
import { DrizzleTermsRepository } from '@/modules/billing/infrastructure/repositories/drizzle-terms.repository';
import { ChurchNotifications } from '@/modules/core/application/church-notifications';
import { DrizzleChurchAccessRepository } from '@/modules/core/infrastructure/repositories/drizzle-church-access.repository';
import { DrizzleOutboxRepository } from '@/modules/core/infrastructure/repositories/drizzle-outbox.repository';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import { nullChurchIdentity } from '@/tests/test-support/church-identity-snapshotter';
import {
  buildBlock,
  buildModuleChurches,
  buildPerson,
  CHURCH,
  DAY_MS,
  dateAfter,
  HOUR_MS,
  MINUTE_MS,
  moduleCalls,
  NOW,
  neverTurnedOn,
  OTHER_CHURCH,
} from '@/tests/test-support/church-modules';
import { buildListPriceReader } from '@/tests/test-support/list-price-reader';
import { buildPrice } from '@/tests/test-support/price-table';
import {
  startUserHeaderApp,
  type UserHeaderApp,
} from '@/tests/test-support/user-header-app';

let server: UserHeaderApp;
const { turn } = moduleCalls(() => server);

/** The seeded Trial's last free day: it costs money from 01/12. */
const LAST_DAY = '2026-11-30';
/** The launch price of the Churches' Member Range, the first. */
const PRICE = 50;
const OUTBOX_BATCH = 50;
const EVERYONE = ['olga', 'fin', 'ada', 'abe', 'pat'];

/** Noon on that day in São Paulo (UTC-3). */
const noonOn = (day: string) => parseInstant({ value: `${day}T15:00:00.000Z` });
const at = (instant: Instant, milliseconds: number) =>
  parseInstant({
    value: new Date(Date.parse(instant) + milliseconds).toISOString(),
  });
/** A block's start or end, which `buildBlock` counts from `NOW`. */
const fromNow = (instant: Instant, milliseconds = 0) =>
  millisecondsBetween({ start: NOW, end: at(instant, milliseconds) });

beforeAll(async () => {
  server = await startUserHeaderApp();
});

afterAll(async () => {
  await server.app.close();
});

beforeEach(async () => {
  // Built with the seeded Trial, which starts on the clock's day.
  setTestClock({ instant: NOW });
  await truncateAll();
  await buildModuleChurches();
  await buildPerson({ key: 'fin', roles: ['finance'] });
  server.emailSender.delivered.length = 0;
});

afterEach(() => {
  resetClock();
});

/** One tick of the server's own Timed work at that instant, then its deliveries. */
async function runTimedWorkAt(instant: Instant) {
  setTestClock({ instant });
  await server.root.timedWork.runner.runDue({ logError: () => {} });
  const result = await server.root.outboxDrainer.drainOnce({
    limit: OUTBOX_BATCH,
  });
  expect(result.failed).toBe(0);
}

interface InboxRow {
  kind: string;
  category: string;
  data: Record<string, unknown>;
}

/** A person's own inbox, oldest first: each row's kind, category and data. */
async function inboxOf(as: string, query = '', church = CHURCH) {
  const res = await server.call({
    as,
    church,
    method: 'GET',
    path: `/notifications${query}`,
  });
  expect(res.statusCode, res.body).toBe(200);
  return (res.json().items as InboxRow[])
    .map(({ kind, category, data }) => ({ kind, category, data }))
    .reverse();
}

/** Everyone's inbox, by person. */
async function inboxes() {
  const all: Record<string, InboxRow[]> = {};
  for (const key of EVERYONE) all[key] = await inboxOf(key);
  return all;
}

const trialNotice = (daysBefore: number, priceReais = PRICE) => ({
  kind: 'trial_ending',
  category: 'billing',
  data: {
    module: 'scheduling',
    lastDay: LAST_DAY,
    daysBefore,
    priceReais,
  },
});

/** Each email sent, as whom it went to and what it said. */
const emails = () =>
  server.emailSender.delivered.map(({ payload, request }) => ({
    to: payload.to,
    kind: payload.kind,
    subject: request.subject,
  }));

const trialEmail = (to: string) => ({
  to: `${to}@modules.test`,
  kind: 'billing.trial-ending',
  subject: m.notification_trial_ending_title(
    { moduleName: 'Escala de voluntários', date: '30/11/2026' },
    { locale: 'pt-BR' },
  ),
});

/** Each email's button link, by whom it went to; null without a button. */
const buttons = () =>
  server.emailSender.delivered.map(({ payload, request }) => ({
    to: payload.to,
    url: request.text.match(/https?:\/\/\S+\/app\/\S+/)?.[0] ?? null,
  }));
/** Módulos of the Church the email is about, whichever one the reader has open. */
const modulesButton = (church = CHURCH) =>
  expect.stringMatching(new RegExp(`/app/modules\\?church=${church}$`));

/** The job as the composition root builds it, apart from Timed work's claim. */
function buildTrialJob() {
  const outboxRepository = new DrizzleOutboxRepository({ db });
  const notifications = new ChurchNotifications({
    outboxRepository,
    churchIdentity: nullChurchIdentity,
    schemas: billingNotificationRequestDataSchemas,
    namedFields: notificationNamedFields,
  });
  const billingAudienceRepository = new DrizzleBillingAudienceRepository({
    db,
  });
  const moduleTrialRepository = new DrizzleModuleTrialRepository({ db });
  const courtesyRepository = new DrizzleCourtesyRepository({ db });
  const termsRepository = new DrizzleTermsRepository({ db });
  const priceTableRepository = new DrizzlePriceTableRepository({ db });
  return new NotifyTrialEndingJob({
    churchAccessRepository: new DrizzleChurchAccessRepository({ db }),
    moduleTrialRepository,
    courtesyRepository,
    billingAudienceRepository,
    termsRepository,
    listPriceReader: buildListPriceReader(),
    priceTableRepository,
    notifications,
    unitOfWork: new DrizzleUnitOfWork({ db }),
    policy: appConfig.billing,
  });
}

describe('job billing.notify-trial-ending', () => {
  it('sends the 7-day and the 1-day notice once each, to the Owner and Finance, by bell and email', async () => {
    // 8 days before the last day: nothing yet.
    await runTimedWorkAt(noonOn('2026-11-22'));
    expect(await inboxes()).toEqual({
      olga: [],
      fin: [],
      ada: [],
      abe: [],
      pat: [],
    });

    // 00:00 on 23/11 in São Paulo is 7 days before the last day.
    await runTimedWorkAt(parseInstant({ value: '2026-11-23T03:00:00.000Z' }));
    await runTimedWorkAt(noonOn('2026-11-24'));
    await runTimedWorkAt(noonOn('2026-11-29'));
    await runTimedWorkAt(noonOn('2026-11-30'));
    await runTimedWorkAt(noonOn('2026-12-01'));

    expect(await inboxes()).toEqual({
      olga: [trialNotice(7), trialNotice(1)],
      fin: [trialNotice(7), trialNotice(1)],
      ada: [],
      abe: [],
      pat: [],
    });
    // The other Church's own Trial ends that day too: to its Owner only.
    expect(
      emails().toSorted((a, b) => String(a.to).localeCompare(String(b.to))),
    ).toEqual([
      trialEmail('bea'),
      trialEmail('bea'),
      trialEmail('fin'),
      trialEmail('fin'),
      trialEmail('olga'),
      trialEmail('olga'),
    ]);
    // Finance can't open Módulos, so gets no button.
    expect(buttons()).toEqual(
      expect.arrayContaining([
        { to: 'olga@modules.test', url: modulesButton() },
        { to: 'bea@modules.test', url: modulesButton(OTHER_CHURCH) },
        { to: 'fin@modules.test', url: null },
      ]),
    );
    expect(buttons().filter(({ to }) => to === 'fin@modules.test')).toEqual([
      { to: 'fin@modules.test', url: null },
      { to: 'fin@modules.test', url: null },
    ]);
  });

  it('sends nothing before 00:00 of the 7th day before, in the Church’s time zone', async () => {
    // 23:59 on 22/11 in São Paulo, already 23/11 in UTC.
    await runTimedWorkAt(parseInstant({ value: '2026-11-23T02:59:00.000Z' }));

    expect(await inboxOf('olga')).toEqual([]);
  });

  it('sends none once the Module is turned off, though the Trial still runs', async () => {
    await runTimedWorkAt(noonOn('2026-11-23'));
    setTestClock({ instant: noonOn('2026-11-25') });
    // During the Trial a turn-off applies at once.
    expect((await turn({ as: 'olga', isOn: false })).statusCode).toBe(200);

    await runTimedWorkAt(noonOn('2026-11-29'));
    await runTimedWorkAt(noonOn('2026-11-30'));

    expect(await inboxOf('olga')).toEqual([trialNotice(7)]);
    expect(await inboxOf('fin')).toEqual([trialNotice(7)]);
  });

  it('names the price in effect when the first Bill that charges it is issued, at this month’s Range', async () => {
    // The first Bill is issued on 01/12, 00:00 in São Paulo.
    await buildPrice({
      memberRange: 1,
      priceReais: 60,
      effectiveFrom: new Date('2026-11-28T03:00:00.000Z'),
    });
    await buildPrice({
      memberRange: 1,
      priceReais: 70,
      effectiveFrom: new Date('2026-12-01T03:00:01.000Z'),
    });
    await runTimedWorkAt(noonOn('2026-11-23'));

    expect(await inboxOf('olga')).toEqual([trialNotice(7, 60)]);
  });

  it('sends one set when it runs twice, one run beside the other or after it', async () => {
    setTestClock({ instant: noonOn('2026-11-23') });
    const [first, second] = [buildTrialJob(), buildTrialJob()];
    await Promise.all([first.run(), second.run()]);
    await first.run();
    await runTimedWorkAt(at(noonOn('2026-11-23'), HOUR_MS));

    expect(await inboxOf('olga')).toEqual([trialNotice(7)]);
    expect(await inboxOf('fin')).toEqual([trialNotice(7)]);
  });
});

/** 12:00 on 10/12 in São Paulo: the seeded Trial ended on 30/11. */
const PAST_TRIAL = noonOn('2026-12-10');
/** 00:00 on 01/01 in São Paulo. */
const MONTH_END = parseInstant({ value: '2027-01-01T03:00:00.000Z' });

const turnedOff = (appliedAt: Instant) => ({
  forBilling: {
    kind: 'module_turned_off',
    category: 'billing',
    data: {
      module: 'scheduling',
      appliedAt,
      churchTimezone: 'America/Sao_Paulo',
      audience: 'billing',
      priceReais: PRICE,
    },
  },
  // No amount: an Admin doesn't see the Church's money.
  forManagers: {
    kind: 'module_turned_off',
    category: 'billing',
    data: {
      module: 'scheduling',
      appliedAt,
      churchTimezone: 'America/Sao_Paulo',
      audience: 'manager',
    },
  },
});

describe('the turn-off bell, from modules.apply-turn-offs', () => {
  it('goes for a turn-off that waited for the month’s end: the amount to the Owner and Finance, none to the Admins', async () => {
    setTestClock({ instant: PAST_TRIAL });
    expect((await turn({ as: 'abe', isOn: false })).statusCode).toBe(200);
    await runTimedWorkAt(at(MONTH_END, -MINUTE_MS));
    expect(await inboxOf('olga')).toEqual([]);

    await runTimedWorkAt(MONTH_END);
    await runTimedWorkAt(at(MONTH_END, HOUR_MS));

    const { forBilling, forManagers } = turnedOff(MONTH_END);
    expect(await inboxes()).toEqual({
      olga: [forBilling],
      fin: [forBilling],
      ada: [forManagers],
      abe: [forManagers],
      pat: [],
    });
    // A bell only.
    expect(emails()).toEqual([]);
  });

  it('goes for a turn-off held by a running block, during the Trial, when the block ends', async () => {
    const asked = noonOn('2026-11-10');
    const blockEnd = at(asked, 2 * HOUR_MS);
    await buildBlock({
      start: fromNow(asked, -HOUR_MS),
      end: fromNow(blockEnd),
    });
    setTestClock({ instant: asked });
    expect((await turn({ isOn: false })).statusCode).toBe(200);

    await runTimedWorkAt(at(blockEnd, -MINUTE_MS));
    expect(await inboxOf('ada')).toEqual([]);
    await runTimedWorkAt(blockEnd);

    const { forBilling, forManagers } = turnedOff(blockEnd);
    expect(await inboxes()).toEqual({
      olga: [forBilling],
      fin: [forBilling],
      ada: [forManagers],
      abe: [forManagers],
      pat: [],
    });
  });

  /** The turn-off applied and its bells queued, none delivered yet. */
  async function queuedAtMonthEnd() {
    setTestClock({ instant: PAST_TRIAL });
    expect((await turn({ as: 'abe', isOn: false })).statusCode).toBe(200);
    setTestClock({ instant: MONTH_END });
    await server.root.timedWork.runner.runDue({ logError: () => {} });
  }

  const loseRole = (key: string, role: 'finance' | 'admin') =>
    db
      .delete(accessGrant)
      .where(and(eq(accessGrant.userId, key), eq(accessGrant.role, role)));

  const deliverNow = () =>
    server.root.outboxDrainer.drainOnce({ limit: OUTBOX_BATCH });

  it('asks again at delivery: nothing to who lost Finance or Admin, no amount to who only manages Modules (#1913)', async () => {
    await buildPerson({ key: 'both', roles: ['finance', 'admin'] });
    await queuedAtMonthEnd();
    await loseRole('fin', 'finance');
    await loseRole('both', 'finance');
    await loseRole('abe', 'admin');

    expect((await deliverNow()).failed).toBe(0);

    const { forBilling, forManagers } = turnedOff(MONTH_END);
    expect(await inboxes()).toEqual({
      olga: [forBilling],
      fin: [],
      ada: [forManagers],
      abe: [],
      pat: [],
    });
    expect(await inboxOf('both')).toEqual([forManagers]);
  });

  it('asks again on a retry: the amount an earlier attempt froze is not told (#1913)', async () => {
    await buildPerson({ key: 'both', roles: ['finance', 'admin'] });
    await queuedAtMonthEnd();
    // The first attempt froze its facts and then died before the bell.
    await db.update(outboxMessage).set({
      attempts: 1,
      payload: sql`${outboxMessage.payload} || jsonb_build_object('facts', ${outboxMessage.payload}->'data')`,
    });
    await loseRole('both', 'finance');
    await loseRole('fin', 'finance');

    expect((await deliverNow()).failed).toBe(0);

    const { forManagers } = turnedOff(MONTH_END);
    expect(await inboxOf('both')).toEqual([forManagers]);
    expect(await inboxOf('fin')).toEqual([]);
  });

  it('never goes for a turn-off applied in its request', async () => {
    setTestClock({ instant: noonOn('2026-11-10') });
    expect((await turn({ isOn: false })).statusCode).toBe(200);

    await runTimedWorkAt(noonOn('2026-11-11'));

    expect(await inboxes()).toEqual({
      olga: [],
      fin: [],
      ada: [],
      abe: [],
      pat: [],
    });
  });
});

describe('the Faturamento category', () => {
  it('files both kinds, and keeps them out of every other category and Ministry filter', async () => {
    await runTimedWorkAt(noonOn('2026-11-23'));
    setTestClock({ instant: PAST_TRIAL });
    await turn({ as: 'olga', isOn: false });
    await runTimedWorkAt(MONTH_END);

    const kinds = async (query: string) =>
      (await inboxOf('olga', query)).map(({ kind }) => kind);
    expect(await kinds('?category=billing')).toEqual([
      'trial_ending',
      'module_turned_off',
    ]);
    for (const other of [
      'schedules',
      'availability',
      'swaps',
      'ministries',
      'events',
      'church',
    ]) {
      expect(await kinds(`?category=${other}`), other).toEqual([]);
    }
    expect(
      await kinds('?ministryId=5a000000-0000-4000-8000-000000000001'),
    ).toEqual([]);
  });
});

/** 01:00 on 01/11 in São Paulo: November's first count, before the tests' runs. */
const NOVEMBER_COUNT = parseInstant({ value: '2026-11-01T04:00:00.000Z' });
const NOVEMBER = new Date('2026-11-01T00:00:00.000Z');
const OCTOBER = new Date('2026-10-01T00:00:00.000Z');
const COUNT_INTERVAL = appConfig.billing.memberCountIntervalMs;

/**
 * The month's highest so far, as an earlier count left it: the job's count
 * keeps the greater of it and the live count, so a Church of five reads as
 * this many. Last month's row is left as it ended.
 */
async function countedBefore(month: Date, highestCount: number) {
  await db.insert(memberCount).values({
    churchId: CHURCH,
    month,
    highestCount,
    countedAt: toDate({ instant: NOVEMBER_COUNT }),
  });
}

/** A member who joined at `instant`: it makes the Church due for a count again. */
async function join(key: string, instant: Instant) {
  await buildPerson({ key });
  await db
    .update(member)
    .set({ createdAt: toDate({ instant }) })
    .where(eq(member.userId, key));
}

/** The Range notices recorded on November's count row. */
async function novemberNoticesSent() {
  const [row] = await db
    .select({ sent: memberCount.rangeNoticesSent })
    .from(memberCount)
    .where(
      and(eq(memberCount.churchId, CHURCH), eq(memberCount.month, NOVEMBER)),
    );
  return row?.sent;
}

const approaching = {
  kind: 'member_range_approaching',
  category: 'billing',
  data: {
    memberCount: 135,
    nextRange: { from: 151, upTo: 500 },
    modules: [{ module: 'scheduling', priceReais: 99 }],
  },
};

const crossed = {
  kind: 'member_range_crossed',
  category: 'billing',
  data: {
    memberCount: 151,
    memberRange: { from: 151, upTo: 500 },
    previousRange: { from: 0, upTo: 150 },
    modules: [{ module: 'scheduling', priceReais: 99, previousPriceReais: 50 }],
  },
};

const NONE = { olga: [], fin: [], ada: [], abe: [], pat: [] };

describe('the Member Range notices, from billing.count-members', () => {
  beforeEach(async () => {
    // Everyone joined in October, before November's first count.
    await db
      .update(member)
      .set({ createdAt: new Date('2026-10-15T12:00:00.000Z') });
  });

  it('warns the Owner and Finance once a Range and month when the highest reaches 90% of its end, never an Admin', async () => {
    await countedBefore(OCTOBER, 135);
    await countedBefore(NOVEMBER, 135);
    await join('nia', at(NOVEMBER_COUNT, HOUR_MS));
    await runTimedWorkAt(NOW);
    await join('ned', at(NOW, HOUR_MS));
    await runTimedWorkAt(at(NOW, COUNT_INTERVAL));

    expect(await inboxes()).toEqual({
      olga: [approaching],
      fin: [approaching],
      ada: [],
      abe: [],
      pat: [],
    });
    expect(
      emails().toSorted((a, b) => String(a.to).localeCompare(String(b.to))),
    ).toEqual(
      ['fin', 'olga'].map((to) => ({
        to: `${to}@modules.test`,
        kind: 'billing.member-range-approaching',
        subject: m.notification_member_range_approaching_title(
          {},
          { locale: 'pt-BR' },
        ),
      })),
    );
    expect(await novemberNoticesSent()).toEqual(['approaching:1']);
  });

  it('says the Range was crossed upward once, with the price it becomes and the one it was', async () => {
    await countedBefore(OCTOBER, 140);
    await countedBefore(NOVEMBER, 151);
    await join('nia', at(NOVEMBER_COUNT, HOUR_MS));
    await runTimedWorkAt(NOW);
    await join('ned', at(NOW, HOUR_MS));
    await runTimedWorkAt(at(NOW, COUNT_INTERVAL));

    expect(await inboxes()).toEqual({
      olga: [crossed],
      fin: [crossed],
      ada: [],
      abe: [],
      pat: [],
    });
    expect(await novemberNoticesSent()).toEqual(['crossed:2']);
  });

  it('never says "crossed" in a Church’s first counted month', async () => {
    await countedBefore(NOVEMBER, 151);
    await join('nia', at(NOVEMBER_COUNT, HOUR_MS));
    await runTimedWorkAt(NOW);

    expect(await inboxes()).toEqual(NONE);
    expect(await novemberNoticesSent()).toEqual([]);
  });

  it('never says "crossed" on a drop below last month’s highest, but warns it is near this month’s Range’s end', async () => {
    await countedBefore(OCTOBER, 160);
    await countedBefore(NOVEMBER, 140);
    await join('nia', at(NOVEMBER_COUNT, HOUR_MS));
    await runTimedWorkAt(NOW);

    const nearEnd = {
      ...approaching,
      data: { ...approaching.data, memberCount: 140 },
    };
    expect(await inboxes()).toEqual({
      olga: [nearEnd],
      fin: [nearEnd],
      ada: [],
      abe: [],
      pat: [],
    });
    expect(await novemberNoticesSent()).toEqual(['approaching:1']);
  });

  it('counts and warns a Church whose only paid Module is locked: locked is on (spec #1552)', async () => {
    await db
      .update(churchModule)
      .set({ lockedSince: dateAfter(-DAY_MS) })
      .where(eq(churchModule.churchId, CHURCH));
    await countedBefore(OCTOBER, 140);
    await countedBefore(NOVEMBER, 151);
    await join('nia', at(NOVEMBER_COUNT, HOUR_MS));
    await runTimedWorkAt(NOW);

    expect(await inboxes()).toEqual({
      olga: [crossed],
      fin: [crossed],
      ada: [],
      abe: [],
      pat: [],
    });
    expect(await novemberNoticesSent()).toEqual(['crossed:2']);
  });

  it('tells nobody in a Church with no paid Module on', async () => {
    await neverTurnedOn();
    await countedBefore(OCTOBER, 140);
    await countedBefore(NOVEMBER, 151);
    await join('nia', at(NOVEMBER_COUNT, HOUR_MS));
    await runTimedWorkAt(NOW);

    expect(await inboxes()).toEqual(NONE);
    expect(await novemberNoticesSent()).toEqual([]);
  });
});

/** Version 2 of the Terms, announced ahead: in effect from 00:00 on 10/11 in São Paulo. */
const TERMS_EFFECTIVE = parseInstant({ value: '2026-11-10T03:00:00.000Z' });

const termsEffective = {
  kind: 'terms_version',
  category: 'billing',
  data: {
    version: '2',
    effectiveFrom: TERMS_EFFECTIVE,
    churchTimezone: 'America/Sao_Paulo',
    moment: 'effective',
  },
};

describe('the Terms notice on its effective day, from billing.notify-trial-ending', () => {
  beforeEach(async () => {
    await db.insert(termsVersion).values({
      version: '2',
      announcedAt: toDate({ instant: NOW }),
      effectiveFrom: toDate({ instant: TERMS_EFFECTIVE }),
    });
  });

  it('tells only the Owner, once, while the version isn’t accepted', async () => {
    // The other Church's Owner accepted it as soon as it took effect.
    await db.insert(termsAcceptance).values({
      churchId: OTHER_CHURCH,
      version: '2',
      acceptedById: 'bea',
      acceptedAt: toDate({ instant: TERMS_EFFECTIVE }),
    });

    await runTimedWorkAt(at(TERMS_EFFECTIVE, -MINUTE_MS));
    expect(await inboxOf('olga')).toEqual([]);

    await runTimedWorkAt(TERMS_EFFECTIVE);
    await runTimedWorkAt(at(TERMS_EFFECTIVE, HOUR_MS));
    await runTimedWorkAt(at(TERMS_EFFECTIVE, 20 * HOUR_MS));

    expect(await inboxes()).toEqual({
      olga: [termsEffective],
      fin: [],
      ada: [],
      abe: [],
      pat: [],
    });
    expect(await inboxOf('bea', '', OTHER_CHURCH)).toEqual([]);
    expect(emails()).toEqual([
      {
        to: 'olga@modules.test',
        kind: 'billing.terms-version',
        // 03:00 UTC on 10/11 is that day's first instant in São Paulo.
        subject: m.email_terms_effective_subject(
          { date: '10/11/2026' },
          { locale: 'pt-BR' },
        ),
      },
    ]);
    expect(buttons()).toEqual([
      { to: 'olga@modules.test', url: modulesButton() },
    ]);
  });

  it('tells the Owner of a Church with no paid Module on too', async () => {
    await neverTurnedOn();

    await runTimedWorkAt(TERMS_EFFECTIVE);

    expect(await inboxes()).toEqual({
      olga: [termsEffective],
      fin: [],
      ada: [],
      abe: [],
      pat: [],
    });
  });

  it('is not sent late, after the effective day', async () => {
    // 00:00 on 11/11 in São Paulo.
    await runTimedWorkAt(at(TERMS_EFFECTIVE, 24 * HOUR_MS));

    expect(await inboxOf('olga')).toEqual([]);
  });
});

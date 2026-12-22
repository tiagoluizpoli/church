import { appConfig } from '@church/app-config';
import { m } from '@church/i18n/messages';
import {
  type Instant,
  millisecondsBetween,
  parseInstant,
  resetClock,
  setTestClock,
} from '@lunalabs/time';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { BillingModuleSwitch } from '@/modules/billing/application/billing-module-switch';
import { NotifyTrialEndingJob } from '@/modules/billing/application/notify-trial-ending-job';
import { billingNotificationRequestDataSchemas } from '@/modules/billing/domain/billing-notification-kinds';
import { DrizzleBillingAudienceRepository } from '@/modules/billing/infrastructure/repositories/drizzle-billing-audience.repository';
import { DrizzleMemberCountRepository } from '@/modules/billing/infrastructure/repositories/drizzle-member-count.repository';
import { DrizzleModuleTrialRepository } from '@/modules/billing/infrastructure/repositories/drizzle-module-trial.repository';
import { DrizzlePriceTableRepository } from '@/modules/billing/infrastructure/repositories/drizzle-price-table.repository';
import { DrizzleTermsRepository } from '@/modules/billing/infrastructure/repositories/drizzle-terms.repository';
import { ChurchNotifications } from '@/modules/core/application/church-notifications';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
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
  HOUR_MS,
  MINUTE_MS,
  moduleCalls,
  NOW,
} from '@/tests/test-support/church-modules';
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
async function inboxOf(as: string, query = '') {
  const res = await server.call({
    as,
    church: CHURCH,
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

const trialNotice = (daysBefore: number) => ({
  kind: 'trial_ending',
  category: 'billing',
  data: {
    module: 'scheduling',
    lastDay: LAST_DAY,
    daysBefore,
    priceReais: PRICE,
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

/** The job as the composition root builds it, apart from Timed work's claim. */
function buildTrialJob() {
  const outboxRepository = new DrizzleOutboxRepository({ db });
  const notifications = new ChurchNotifications({
    outboxRepository,
    churchIdentity: nullChurchIdentity,
    schemas: billingNotificationRequestDataSchemas,
  });
  const billingAudienceRepository = new DrizzleBillingAudienceRepository({
    db,
  });
  const moduleTrialRepository = new DrizzleModuleTrialRepository({ db });
  return new NotifyTrialEndingJob({
    moduleTrialRepository,
    billingAudienceRepository,
    listPrices: new BillingModuleSwitch({
      churchRepository: new DrizzleChurchRepository({ db }),
      memberCountRepository: new DrizzleMemberCountRepository({ db }),
      moduleTrialRepository,
      priceTableRepository: new DrizzlePriceTableRepository({ db }),
      termsRepository: new DrizzleTermsRepository({ db }),
      billingAudienceRepository,
      notifications,
      config: appConfig,
    }),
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

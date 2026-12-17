import {
  availabilityCheck,
  ministry,
  ministryMembership,
  user,
} from '@church/db';
import { env } from '@church/env/server';
import { NotFoundError } from '@lunalabs/building-blocks';
import { fromDate, today } from '@lunalabs/time';
import { and, asc, count, eq, inArray, isNull, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCompositionRoot } from '@/main/di/composition-root';
import { emailTemplates } from '@/main/di/email-templates';
import { permissionCatalog } from '@/main/di/permission-catalog';
import type { ChurchPermissionQuestion } from '@/main/di/permission-catalog.types';
import { registerControllers } from '@/main/fastify/register-controllers';
import { createFastify } from '@/main/fastify/setup';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { DbMinistryManager } from '@/modules/core/application/db-ministry-manager';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { CycleId } from '@/modules/core/domain/branded-ids/cycle-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleRoleRepository } from '@/modules/core/infrastructure/repositories/drizzle-role.repository';
import { DrizzleSectorRepository } from '@/modules/core/infrastructure/repositories/drizzle-sector.repository';
import { CaptureEmailSender } from '@/modules/core/infrastructure/services/capture-email-sender';
import { DEVELOPMENT_CHURCH_TIMEZONE } from '@/seeds/blueprints/development';
import { createDevelopmentReseedPhases } from '@/seeds/development/phases';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import {
  testDb as db,
  truncateAll,
} from '@/tests/integration/repositories/setup';
import {
  AWKWARD_LEADER,
  type AwkwardMinistries,
  addAwkwardMinistries,
} from '@/tests/test-support/awkward-ministries';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import { InMemoryObjectStorage } from '@/tests/test-support/in-memory-object-storage';
import { createSchedulingManagers } from '@/tests/test-support/scheduling-schedule.helpers';

/** Covers the whole seed in one page. */
const ALL = 50;
const ADMIN = 'silvia.tavares@igreja-semente.test';
const OWNER = 'helena.duarte@igreja-semente.test';
const LEADER_OF_ONE = 'natalia.viana@igreja-semente.test';
const VOLUNTEER = 'rafael.moura@igreja-semente.test';
const PLAIN_MEMBER = 'vitoria.ribeiro@igreja-colheita.test';

interface ScheduleRow {
  ministry: { id: string };
  cycle: { id: string; state: string };
  stage: string;
}

let app: FastifyTypedInstance;
let churchId: ChurchId;
let awkward: AwkwardMinistries;

/** The caller is whoever the request names: signing in is not under test. */
const headerSession: SessionGateway = {
  lookup: async ({ headers }) => ({
    userId: UserId.from(headers.get('x-user') ?? ''),
    activeOrganizationId: churchId,
  }),
  setActiveChurch: async () => undefined,
};

beforeAll(async () => {
  await truncateAll();
  // Fresh statistics after the clear, as the reseed's own test does.
  await db.execute(sql`analyze`);
  const objectStorage = new InMemoryObjectStorage();
  const phases = createDevelopmentReseedPhases({
    pool: db.$client,
    anchor: today({
      instant: fromDate({ date: new Date() }),
      timeZone: DEVELOPMENT_CHURCH_TIMEZONE,
    }),
    objectStorage,
  });
  const seeded = await phases.load();
  await phases.upcoming({ seeded });
  churchId = ChurchId.from(seeded.church.id);
  awkward = await addAwkwardMinistries({
    db,
    churchId,
    otherChurchId: seeded.secondChurch.id,
  });
  const { controllers } = createCompositionRoot({
    objectStorage,
    sessionGateway: headerSession,
    emailSender: new CaptureEmailSender({
      appName: 'Church',
      templates: emailTemplates,
    }),
    webShell: { publicOrigin: env.CORS_ORIGIN, readIndexHtml: async () => '' },
  });
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  await app.register(
    (instance) => registerControllers({ app: instance, controllers }),
    { prefix: '/api/v1' },
  );
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
});

async function userIdOf(email: string): Promise<string> {
  const [row] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email));
  if (!row) throw new Error(`no ${email} in the seed`);
  return row.id;
}

/** What one caller gets over HTTP. */
function callerOf(userId: string) {
  return async (url: string) =>
    app.inject({
      method: 'GET',
      url: `/api/v1${url}`,
      headers: { 'x-user': userId },
    });
}

async function answersFor(userId: string) {
  const get = callerOf(userId);
  const read = async (url: string) => {
    const response = await get(url);
    expect(response.statusCode, url).toBe(200);
    return response.json();
  };
  return {
    read,
    get,
    ministries: await read('/ministries'),
    directory: await read(`/ministries/directory?limit=${ALL}`),
    schedules: await read(`/prepare/schedules?period=all&limit=${ALL}`),
    insights: await read('/prepare/insights'),
  };
}

type Answers = Awaited<ReturnType<typeof answersFor>>;

const idsOf = (rows: { id: string }[]) => rows.map(({ id }) => id);

/** The Church's active Ministries in list order, read past every list. */
async function activeMinistryIds(): Promise<string[]> {
  const rows = await db
    .select({ id: ministry.id })
    .from(ministry)
    .where(and(eq(ministry.churchId, churchId), isNull(ministry.deletedAt)))
    .orderBy(asc(sql`lower(${ministry.name})`), asc(ministry.id));
  return idsOf(rows);
}

function stagesOf(schedules: ScheduleRow[]) {
  const counts: Record<string, number> = {
    // biome-ignore lint/style/useNamingConvention: stage names are the wire keys
    to_prepare: 0,
    asking: 0,
    assigning: 0,
    published: 0,
    // biome-ignore lint/style/useNamingConvention: stage names are the wire keys
    not_serving: 0,
  };
  for (const { stage, cycle } of schedules) {
    if (cycle.state !== 'past') counts[stage] = (counts[stage] ?? 0) + 1;
  }
  return counts;
}

async function checksAskedIn(ministryIds: string[]) {
  const rows = await db
    .select({ cycleId: availabilityCheck.cycleId, asked: count() })
    .from(availabilityCheck)
    .innerJoin(
      ministryMembership,
      eq(ministryMembership.id, availabilityCheck.ministryMembershipId),
    )
    .where(
      and(
        inArray(ministryMembership.ministryId, ministryIds),
        eq(ministryMembership.status, 'active'),
        isNull(availabilityCheck.withdrawnAt),
      ),
    )
    .groupBy(availabilityCheck.cycleId)
    .orderBy(asc(availabilityCheck.cycleId));
  return new Map(rows.map(({ cycleId, asked }) => [cycleId, asked]));
}

describe('what each caller is shown', () => {
  it('shows an admin every active Ministry of the Church and no other', async () => {
    const admin = await answersFor(await userIdOf(ADMIN));
    const active = await activeMinistryIds();

    expect(active.length).toBeGreaterThan(awkward.ledIds.length);
    expect(active).not.toContain(awkward.archivedId);
    expect(active).not.toContain(awkward.foreignId);
    expect(idsOf(admin.ministries.ministries)).toEqual(active);
    expect(idsOf(admin.directory.ministries)).toEqual(active);
    expect(admin.directory.counts.total).toBe(active.length);
    expect(idsOf(admin.schedules.options.ministries)).toEqual(active);
    const schedules: ScheduleRow[] = admin.schedules.schedules;
    expect(new Set(schedules.map((row) => row.ministry.id))).toEqual(
      new Set(active),
    );
    expect(admin.schedules.counts).toEqual(stagesOf(schedules));
  });

  // The database allows a Ministry Participation in another Church's Ministry;
  // no path of the app writes one.
  it("never names another Church's Ministry among the people needed per Ministry", async () => {
    for (const email of [OWNER, ADMIN]) {
      const { insights } = await answersFor(await userIdOf(email));
      const shown = insights.focus.ministries.map(
        (row: { ministryId: string }) => row.ministryId,
      );
      expect(shown.length, email).toBeGreaterThan(0);
      expect(shown, email).not.toContain(awkward.foreignId);
    }
  });

  it.each([
    ['one', async () => ({ userId: await userIdOf(LEADER_OF_ONE), led: 1 })],
    ['several', async () => ({ userId: AWKWARD_LEADER, led: 3 })],
  ])("shows a leader of %s exactly their Ministries' part of it", async (_label, who) => {
    const { userId, led } = await who();
    const admin = await answersFor(await userIdOf(ADMIN));
    const leader = await answersFor(userId);
    const ledIds = idsOf(leader.ministries.ministries);
    const isLed = (id: string) => ledIds.includes(id);
    const onlyLed = (rows: { id: string }[]) =>
      rows.filter(({ id }) => isLed(id));

    expect(ledIds).toHaveLength(led);
    if (userId === AWKWARD_LEADER) {
      expect(new Set(ledIds)).toEqual(new Set(awkward.ledIds));
    }
    expect(leader.ministries.ministries).toEqual(
      onlyLed(admin.ministries.ministries),
    );

    expect(leader.directory.ministries).toEqual(
      onlyLed(admin.directory.ministries),
    );
    const directory = '/ministries/directory?limit=50&status=';
    const review = onlyLed((await admin.read(`${directory}review`)).ministries);
    const bare = onlyLed(
      (await admin.read(`${directory}no-sectors`)).ministries,
    );
    expect(leader.directory.counts).toEqual({
      total: led,
      review: review.length,
      noSectors: bare.length,
    });
    expect((await leader.read(`${directory}no-sectors`)).ministries).toEqual(
      bare,
    );

    const schedules: ScheduleRow[] = admin.schedules.schedules.filter(
      (row: ScheduleRow) => isLed(row.ministry.id),
    );
    expect(schedules.length).toBeGreaterThan(0);
    expect(leader.schedules.schedules).toEqual(schedules);
    expect(leader.schedules.counts).toEqual(stagesOf(schedules));
    expect(leader.schedules.options.ministries).toEqual(
      onlyLed(admin.schedules.options.ministries),
    );

    const perMinistry = admin.insights.focus.ministries.filter(
      (row: { ministryId: string }) => isLed(row.ministryId),
    );
    expect(perMinistry.length).toBeGreaterThan(0);
    expect(leader.insights.focus.ministries).toEqual(perMinistry);
    const asked = await checksAskedIn(ledIds);
    const focus = leader.insights.cycles.find(
      (row: { cycleId: string }) =>
        row.cycleId === leader.insights.focus.cycleId,
    );
    expect(focus.needed).toBe(
      perMinistry.reduce(
        (sum: number, row: { needed: number }) => sum + row.needed,
        0,
      ),
    );
    for (const row of leader.insights.cycles) {
      expect(row.asked, row.name).toBe(asked.get(row.cycleId) ?? 0);
    }
  });

  it('opens exactly the Schedules it lists, and refuses the rest as missing', async () => {
    for (const userId of [await userIdOf(ADMIN), AWKWARD_LEADER]) {
      const { get, schedules } = await answersFor(userId);
      const listed: ScheduleRow[] = schedules.schedules;
      const cycleIds = new Set(listed.map(({ cycle }) => cycle.id));
      const ministryIds = [
        ...(await activeMinistryIds()),
        awkward.archivedId,
        awkward.foreignId,
      ];
      for (const ministryId of ministryIds) {
        for (const cycleId of cycleIds) {
          const row = listed.find(
            (schedule) =>
              schedule.ministry.id === ministryId &&
              schedule.cycle.id === cycleId,
          );
          const url = `/prepare/schedules/${ministryId}/${cycleId}`;
          const response = await get(url);
          expect(response.statusCode, url).toBe(row ? 200 : 404);
          if (row) expect(response.json()).toEqual(row);
        }
      }
    }
  });

  it('narrows by the Ministry asked for inside what the leader may see', async () => {
    const leader = await answersFor(AWKWARD_LEADER);
    const [ledId] = awkward.ledIds;
    const { servedId, archivedId, foreignId } = awkward;
    const of = (ministryId: string | undefined) =>
      leader.read(
        `/prepare/schedules?period=all&limit=${ALL}&ministryId=${ministryId}`,
      );

    expect((await of(ledId)).schedules).toEqual(
      leader.schedules.schedules.filter(
        (row: ScheduleRow) => row.ministry.id === ledId,
      ),
    );
    for (const ministryId of [servedId, archivedId, foreignId]) {
      const { counts, options } = leader.schedules;
      expect(await of(ministryId)).toEqual({ schedules: [], counts, options });
    }
  });

  it('refuses whoever leads nothing, before any list runs', async () => {
    for (const email of [VOLUNTEER, PLAIN_MEMBER]) {
      const get = callerOf(await userIdOf(email));
      for (const url of [
        '/ministries',
        '/ministries/directory',
        '/prepare/schedules',
        '/prepare/insights',
        `/prepare/schedules/${awkward.servedId}/${awkward.servedId}`,
      ]) {
        expect((await get(url)).statusCode, `${email} ${url}`).toBe(403);
      }
    }
  });
});

// Over HTTP the 403 comes first, so here the lists are asked past it, with the
// caller's real rules and everybody's rows there.
describe('somebody who holds nothing, at the list itself', () => {
  const reviewAnswers: [] = [];
  const ministryRepo = new DrizzleMinistryRepository({ db, reviewAnswers });
  const ministryManager = new DbMinistryManager({
    ministryRepo,
    invitationRepo: {} as never,
    unitOfWork: {} as never,
    sectorRepo: new DrizzleSectorRepository({ db }),
    roleRepo: new DrizzleRoleRepository({ db }),
  });
  const { scheduleReadModel } = createSchedulingManagers().participationModules;
  const authorityManager = new DbAuthorityManager<ChurchPermissionQuestion>({
    permissionCatalog,
    actorRepository: new DrizzleAuthorityActorResolver({ db }),
    scopeRepository: {} as never,
    ministryRepository: ministryRepo,
  });

  async function listsFor(userId: string) {
    const caller = { churchId, userId: UserId.from(userId) };
    const access = await authorityManager.resolveAccess(caller);
    const ministries = {
      churchId,
      visibleTo: { access, permission: 'core:ministries.view' },
    };
    const schedules = {
      churchId,
      visibleTo: { access, permission: 'scheduling:schedules.view' as const },
    };
    return {
      listMinistries: () => ministryManager.listVisible(ministries),
      listMinistryDirectory: () =>
        ministryManager.listPage({ ...ministries, status: 'any', limit: ALL }),
      listSchedules: () =>
        scheduleReadModel.listSchedules({
          ...schedules,
          filters: { period: 'all' },
          limit: ALL,
        }),
      getScheduleInsights: () =>
        scheduleReadModel.getScheduleInsights(schedules),
      getSchedule: (ministryId: MinistryId, cycleId: CycleId) =>
        scheduleReadModel.getSchedule({ ...schedules, ministryId, cycleId }),
    };
  }

  /** One Schedule an admin opens. */
  async function anySchedule() {
    const admin: Answers = await answersFor(await userIdOf(ADMIN));
    const [row]: ScheduleRow[] = admin.schedules.schedules;
    return {
      ministryId: MinistryId.from(row?.ministry.id ?? ''),
      cycleId: CycleId.from(row?.cycle.id ?? ''),
    };
  }

  it('gives an admin rows here, so an empty list below means something', async () => {
    const lists = await listsFor(await userIdOf(ADMIN));
    const { ministryId, cycleId } = await anySchedule();

    expect(await lists.listMinistries()).not.toEqual([]);
    expect((await lists.listMinistryDirectory()).counts.total).toBeGreaterThan(
      0,
    );
    expect((await lists.listSchedules()).schedules).not.toEqual([]);
    expect((await lists.getScheduleInsights()).focus).not.toBeNull();
    expect((await lists.getSchedule(ministryId, cycleId)).ministry.id).toBe(
      ministryId,
    );
  });

  describe.each([
    ['a plain Church Member', PLAIN_MEMBER],
    ['a Volunteer who leads nothing', VOLUNTEER],
  ])('%s', (_label, email) => {
    const lists = async () => listsFor(await userIdOf(email));

    it('listMinistries is empty', async () => {
      expect(await (await lists()).listMinistries()).toEqual([]);
    });

    it('listMinistryDirectory is empty, and so are its counts', async () => {
      const page = await (await lists()).listMinistryDirectory();
      expect(page.ministries).toEqual([]);
      expect(page.nextCursor).toBeUndefined();
      expect(page.counts).toEqual({ total: 0, review: 0, noSectors: 0 });
    });

    it('listSchedules is empty, and so are its counts and options', async () => {
      const page = await (await lists()).listSchedules();
      expect(page).toEqual({
        schedules: [],
        nextCursor: undefined,
        counts: stagesOf([]),
        options: { ministries: [] },
      });
    });

    it('getScheduleInsights totals nothing', async () => {
      const { cycles, focus } = await (await lists()).getScheduleInsights();
      expect(cycles).toEqual([]);
      expect(focus).toBeNull();
    });

    it('getSchedule finds nothing', async () => {
      const { ministryId, cycleId } = await anySchedule();
      await expect(
        (await lists()).getSchedule(ministryId, cycleId),
      ).rejects.toThrow(NotFoundError);
    });
  });
});

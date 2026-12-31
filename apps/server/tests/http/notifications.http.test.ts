import { ministry } from '@church/db';
import { m } from '@church/i18n/messages';
import { InboxNotificationManager } from '@lunalabs/notifications';
import { parseInstant } from '@lunalabs/time';
import { eq } from 'drizzle-orm';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { inboxKinds } from '@/main/di/notification-kinds';
import { createFastify } from '@/main/fastify/setup';
import { AuthorityGuard } from '@/modules/core/api/auth/authority-guard';
import { NotificationController } from '@/modules/core/api/controllers/notification-controller';
import { memberNotificationSchemas } from '@/modules/core/api/dtos/member-notification.dto';
import { DbActiveChurchResolver } from '@/modules/core/application/db-active-church-resolver';
import { DbAuthorityManager } from '@/modules/core/application/db-authority-manager';
import { DbNotificationManager } from '@/modules/core/application/db-notification-manager';
import { DrizzleAuthorityActorResolver } from '@/modules/core/infrastructure/auth/drizzle-authority-actor-resolver';
import { DrizzleChurchMembershipRepository } from '@/modules/core/infrastructure/auth/drizzle-church-membership-repository';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { DrizzleMinistryRepository } from '@/modules/core/infrastructure/repositories/drizzle-ministry.repository';
import { DrizzleNotificationRepository } from '@/modules/core/infrastructure/repositories/drizzle-notification.repository';
import { buildChurchMembership } from '@/seeds/builders/church';
import { buildUser } from '@/seeds/builders/identity';
import { buildMinistry } from '@/seeds/builders/ministry';
import { buildNotification } from '@/seeds/builders/notification';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { DrizzleUnitOfWork } from '@/shared/infrastructure/repositories/drizzle-unit-of-work';
import {
  notificationKindCases as cases,
  KIDS_ID,
  MEDIA_ID,
  type NotificationKindCase,
  WORSHIP_ID,
} from '@/tests/main/di/notification-kind-cases';
import {
  schedulingTestDb as db,
  resetSchedulingPhase3Db,
  seedSchedulingPhase3Base,
} from '@/tests/scheduling-reshape/setup';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import { schedulingInboxPage } from '@/tests/test-support/inbox-page-rewording';
import { testSessionGateway } from '@/tests/test-support/session-gateway';

vi.mock('@/main/di/server-auth', () => ({
  auth: { api: { getSession: vi.fn(), setActiveOrganization: vi.fn() } },
}));
const { auth } = await import('@/main/di/server-auth');
const getSession = vi.mocked(auth.api.getSession);

const PAGE_SIZE = 50;
const OTHER_USER_ID = 'other-inbox-user';
const CHOIR_ID = '5a000000-0000-4000-8000-000000000004';
const WELCOME_ID = '5a000000-0000-4000-8000-000000000005';

let app: FastifyTypedInstance;

beforeAll(async () => {
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  const actorRepository = new DrizzleAuthorityActorResolver({ db });
  const controller = new NotificationController({
    sessionGateway: testSessionGateway(),
    notificationManager: new DbNotificationManager({
      inbox: new InboxNotificationManager({
        notificationRepository: new DrizzleNotificationRepository({
          db,
          inboxKinds,
        }),
        defaultPageSize: PAGE_SIZE,
      }),
      notificationKinds: schedulingInboxPage({ db }),
      inboxKinds,
      churchRepository: new DrizzleChurchRepository({ db }),
      ministryRepository: new DrizzleMinistryRepository({
        db,
        reviewAnswers: [],
      }),
    }),
    activeChurchResolver: new DbActiveChurchResolver({
      actorRepository,
      membershipRepository: new DrizzleChurchMembershipRepository({ db }),
      churchRepository: new DrizzleChurchRepository({ db }),
      unitOfWork: new DrizzleUnitOfWork({ db }),
    }),
    authorityGuard: new AuthorityGuard({
      manager: new DbAuthorityManager({
        actorRepository,
        scopeRepository: {} as never,
        ministryRepository: {} as never,
      }),
    }),
    maxPageSize: PAGE_SIZE,
    memberNotifications: memberNotificationSchemas({ inboxKinds }),
  });
  await app.register(
    async (instance) => {
      instance.register(controller.registerRoutes.bind(controller), {
        prefix: controller.prefix,
      });
    },
    { prefix: '/api/v1' },
  );
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  vi.resetAllMocks();
  await resetSchedulingPhase3Db();
});

/** Row number `n` of the caller's inbox, as a fixed id that also breaks Instant ties. */
function rowId(n: number): string {
  return `9a000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

interface InboxRow {
  n: number;
  kindCase: NotificationKindCase;
  at: string;
  read?: true;
}

/**
 * The caller's inbox in Church A (America/Sao_Paulo, UTC-3): one row per
 * kind. Row 1 is the last instant of
 * 2026-12-02 there, row 2 the first of 2026-12-03, row 4 the last of
 * 2026-12-03 and row 5 the first of 2026-12-04; rows 6-8 share one Instant.
 */
const inbox: InboxRow[] = [
  { n: 1, kindCase: cases.schedule_published, at: '2026-12-03T02:59:59.999Z' },
  {
    n: 2,
    kindCase: cases.availability_opened,
    at: '2026-12-03T03:00:00.000Z',
    read: true,
  },
  {
    n: 3,
    kindCase: cases.availability_reminder,
    at: '2026-12-03T18:00:00.000Z',
  },
  { n: 4, kindCase: cases.schedule_updated, at: '2026-12-04T02:59:59.999Z' },
  {
    n: 5,
    kindCase: cases.cycle_ready_to_prepare,
    at: '2026-12-04T03:00:00.000Z',
  },
  {
    n: 6,
    kindCase: cases.swap_request,
    at: '2026-12-04T15:00:00.000Z',
    read: true,
  },
  {
    n: 7,
    kindCase: cases.swap_request_answered,
    at: '2026-12-04T15:00:00.000Z',
  },
  {
    n: 8,
    kindCase: cases.swap_request_covered,
    at: '2026-12-04T15:00:00.000Z',
  },
  {
    n: 9,
    kindCase: cases.swap_request_placed,
    at: '2026-12-05T12:00:00.000Z',
    read: true,
  },
  {
    n: 10,
    kindCase: cases.ministry_invitation,
    at: '2026-12-05T13:00:00.000Z',
  },
  {
    n: 11,
    kindCase: cases.ministry_added,
    at: '2026-12-05T14:00:00.000Z',
    read: true,
  },
  { n: 12, kindCase: cases.ministry_removed, at: '2026-12-05T15:00:00.000Z' },
  {
    n: 13,
    kindCase: cases.ministry_leader_level_changed,
    at: '2026-12-05T16:00:00.000Z',
  },
  { n: 14, kindCase: cases.event_changed, at: '2026-12-06T12:00:00.000Z' },
  {
    n: 15,
    kindCase: cases.event_cancelled,
    at: '2026-12-06T13:00:00.000Z',
    read: true,
  },
];

const UNREAD_COUNT = 10;

/**
 * The caller's inbox, plus rows that must never show: another User's in the
 * same Church (naming a Ministry the caller's rows never name) and the
 * caller's own in another Church. Ministries carry current names that differ
 * from the frozen ones; one is named by no row at all.
 */
async function seedInbox() {
  const base = await seedSchedulingPhase3Base();
  const { churchAId, churchBId, adminUserId, ministryBId } = base;
  await buildMinistry({
    db,
    churchId: churchAId,
    id: WORSHIP_ID,
    name: 'Adoração',
  });
  await buildMinistry({
    db,
    churchId: churchAId,
    id: KIDS_ID,
    name: 'Infantil',
  });
  await buildMinistry({ db, churchId: churchAId, id: MEDIA_ID, name: 'Mídia' });
  await buildMinistry({ db, churchId: churchAId, id: CHOIR_ID, name: 'Coral' });
  await buildMinistry({
    db,
    churchId: churchAId,
    id: WELCOME_ID,
    name: 'Acolhimento',
  });
  for (const { n, kindCase, at, read } of inbox) {
    await buildNotification({
      db,
      id: rowId(n),
      userId: adminUserId,
      churchId: churchAId,
      createdAt: parseInstant({ value: at }),
      readAt: read
        ? parseInstant({ value: '2026-12-06T20:00:00.000Z' })
        : undefined,
      payload: kindCase.payload,
    });
  }
  await buildUser({
    db,
    id: OTHER_USER_ID,
    name: 'Other',
    email: 'other-inbox@test.com',
  });
  await buildChurchMembership({
    db,
    churchId: churchAId,
    userId: OTHER_USER_ID,
    accessLevel: 'member',
  });
  await buildNotification({
    db,
    userId: OTHER_USER_ID,
    churchId: churchAId,
    createdAt: parseInstant({ value: '2026-12-04T15:00:00.000Z' }),
    payload: {
      kind: 'ministry_invitation',
      data: {
        ministryInvitationId: '5b000000-0000-4000-8000-000000000001',
        ministryId: CHOIR_ID,
        ministryName: 'Coral',
        churchName: 'Igreja Graça',
        churchLogoUrl: null,
        churchAccent: null,
        churchTimezone: 'America/Sao_Paulo',
        inviterName: 'Lídia',
        ministryAccessLevel: 'volunteer',
        roleNames: ['Recepção'],
        expiresAt: parseInstant({ value: '2026-12-20T13:00:00.000Z' }),
      },
    },
  });
  await buildNotification({
    db,
    userId: adminUserId,
    churchId: churchBId,
    createdAt: parseInstant({ value: '2026-12-04T15:00:00.000Z' }),
    payload: {
      kind: 'ministry_invitation',
      data: {
        ministryInvitationId: '5b000000-0000-4000-8000-000000000002',
        ministryId: ministryBId,
        ministryName: 'Scheduling Ministry B',
        churchName: 'Igreja Graça',
        churchLogoUrl: null,
        churchAccent: null,
        churchTimezone: 'America/Sao_Paulo',
        inviterName: 'Lídia',
        ministryAccessLevel: 'volunteer',
        roleNames: ['Recepção'],
        expiresAt: parseInstant({ value: '2026-12-20T13:00:00.000Z' }),
      },
    },
  });
  getSession.mockResolvedValue({
    user: { id: adminUserId },
    session: { activeOrganizationId: churchAId },
  } as never);
  return base;
}

interface ListResponse {
  items: { id: string; category: string }[];
  nextCursor?: string;
  unreadCount: number;
}

async function list(query: string) {
  const response = await app.inject({
    method: 'GET',
    url: `/api/v1/notifications?${query}`,
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json<ListResponse>();
}

/** The row numbers a list returned, in its order. */
async function rows(query: string): Promise<number[]> {
  const page = await list(query);
  return page.items.map(({ id }) => Number(id.slice(-12)));
}

const NEWEST_FIRST = [15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];

describe('GET /notifications filters', () => {
  it('lists the whole inbox newest first, equal Instants by id, each with its category', async () => {
    await seedInbox();

    const page = await list('');

    expect(page.items.map(({ id }) => Number(id.slice(-12)))).toEqual(
      NEWEST_FIRST,
    );
    expect(page.items.map(({ category }) => category)).toEqual(
      NEWEST_FIRST.map(
        (n) => inbox.find((row) => row.n === n)?.kindCase.category,
      ),
    );
    expect(page.unreadCount).toBe(UNREAD_COUNT);
    expect(page.nextCursor).toBeUndefined();
  });

  it('keeps only unread rows', async () => {
    await seedInbox();

    expect(await rows('unread=true')).toEqual([
      14, 13, 12, 10, 8, 7, 5, 4, 3, 1,
    ]);
    expect(await rows('unread=false')).toEqual(NEWEST_FIRST);
  });

  it.each([
    ['schedules', [9, 8, 5, 4, 1]],
    ['availability', [3, 2]],
    ['swaps', [7, 6]],
    ['ministries', [13, 12, 11, 10]],
    ['events', [15, 14]],
  ])('keeps only the %s category', async (category, expected) => {
    await seedInbox();

    expect(await rows(`category=${category}`)).toEqual(expected);
  });

  it('keeps rows naming a Ministry, among several or alone, never a row naming none', async () => {
    await seedInbox();

    expect(await rows(`ministryId=${KIDS_ID}`)).toEqual([14, 13, 10, 5, 4, 3]);
    expect(await rows(`ministryId=${MEDIA_ID}`)).toEqual([15, 14, 12, 9, 7]);
    expect(await rows(`ministryId=${WELCOME_ID}`)).toEqual([]);
  });

  it('matches Período days at the Church Timezone midnight, inclusive', async () => {
    await seedInbox();

    expect(await rows('from=2026-12-02&to=2026-12-02')).toEqual([1]);
    expect(await rows('from=2026-12-03&to=2026-12-03')).toEqual([4, 3, 2]);
    expect(await rows('from=2026-12-04')).toEqual([
      15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5,
    ]);
    expect(await rows('to=2026-12-03')).toEqual([4, 3, 2, 1]);
    expect(await rows('from=2026-12-07')).toEqual([]);
  });

  it('combines every filter', async () => {
    await seedInbox();

    expect(
      await rows(
        `unread=true&category=schedules&ministryId=${WORSHIP_ID}&from=2026-12-03&to=2026-12-04`,
      ),
    ).toEqual([8, 5]);
  });

  it('keeps the unread count whole-inbox under any filter', async () => {
    await seedInbox();

    for (const query of [
      'unread=true',
      'category=events',
      `ministryId=${WELCOME_ID}`,
      'from=2026-12-07',
    ]) {
      expect((await list(query)).unreadCount, query).toBe(UNREAD_COUNT);
    }
  });

  it('pages a filtered list with the cursor, without gaps or repeats', async () => {
    await seedInbox();

    const pageThrough = async (filter: string) => {
      const seen: number[] = [];
      let cursor: string | undefined;
      do {
        const page = await list(
          `${filter}&limit=2${cursor ? `&cursor=${cursor}` : ''}`,
        );
        expect(page.items.length).toBeLessThanOrEqual(2);
        seen.push(...page.items.map(({ id }) => Number(id.slice(-12))));
        cursor = page.nextCursor;
      } while (cursor);
      return seen;
    };

    expect(await pageThrough('category=schedules')).toEqual([9, 8, 5, 4, 1]);
    expect(await pageThrough('unread=true&from=2026-12-04')).toEqual([
      14, 13, 12, 10, 8, 7, 5,
    ]);
    expect(await pageThrough(`ministryId=${WORSHIP_ID}`)).toEqual([
      15, 14, 11, 8, 6, 5, 2, 1,
    ]);
  });

  it('refuses an inverted Período, an unknown category, a malformed Ministry id or unread value', async () => {
    await seedInbox();

    for (const { query, instancePath } of [
      { query: 'from=2026-12-05&to=2026-12-04', instancePath: '/to' },
      { query: 'from=2026-02-30', instancePath: '/from' },
      { query: 'category=birthdays', instancePath: '/category' },
      { query: 'ministryId=not-a-uuid', instancePath: '/ministryId' },
      { query: 'unread=maybe', instancePath: '/unread' },
    ]) {
      const response = await app.inject({
        method: 'GET',
        url: `/api/v1/notifications?${query}`,
      });

      expect(response.statusCode, query).toBe(422);
      expect(response.json(), query).toEqual({
        error: 'VALIDATION_ERROR',
        message: m.common_validation_error(),
        issues: [expect.objectContaining({ instancePath })],
      });
    }
  });
});

describe('GET /notifications/ministries', () => {
  it("lists the Ministries the caller's own rows name, by current name, never another inbox's", async () => {
    await seedInbox();

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/notifications/ministries',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      items: [
        { id: WORSHIP_ID, name: 'Adoração' },
        { id: KIDS_ID, name: 'Infantil' },
        { id: MEDIA_ID, name: 'Mídia' },
      ],
    });
  });

  it('breaks equal names by id, an archived Ministry still offered', async () => {
    await seedInbox();
    // Archiving frees the name, so two Ministries may share one.
    await db
      .update(ministry)
      .set({ name: 'Louvor', deletedAt: new Date('2026-12-06T21:00:00.000Z') })
      .where(eq(ministry.id, MEDIA_ID));
    await db
      .update(ministry)
      .set({ name: 'Louvor' })
      .where(eq(ministry.id, KIDS_ID));

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/notifications/ministries',
    });

    expect(response.json()).toEqual({
      items: [
        { id: WORSHIP_ID, name: 'Adoração' },
        { id: KIDS_ID, name: 'Louvor' },
        { id: MEDIA_ID, name: 'Louvor' },
      ],
    });
  });

  it('offers no Ministry that no longer exists', async () => {
    const { churchAId } = await seedInbox();
    getSession.mockResolvedValue({
      user: { id: OTHER_USER_ID },
      session: { activeOrganizationId: churchAId },
    } as never);
    await db.delete(ministry).where(eq(ministry.id, CHOIR_ID));

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/notifications/ministries',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ items: [] });
  });
});

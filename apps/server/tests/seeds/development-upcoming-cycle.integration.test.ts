import { addCalendarMonths, fromDate, today } from '@lunalabs/time';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCompositionRoot } from '@/main/di/composition-root';
import {
  NOTIFICATION_KIND_OPTIONS,
  notificationMinistryIds,
} from '@/main/di/notification-kinds';
import type { NotificationKind } from '@/main/di/notification-kinds.types';
import { registerControllers } from '@/main/fastify/register-controllers';
import { createFastify } from '@/main/fastify/setup';
import type { NotificationPayload } from '@/modules/core/domain/notification-kinds';
import { SEED_PERSONA_PASSWORD } from '@/seeds/blueprints/credentials';
import { DEVELOPMENT_CHURCH_TIMEZONE } from '@/seeds/blueprints/development';
import { createDevelopmentReseedPhases } from '@/seeds/development/phases';
import { availabilityCheckProblems } from '@/seeds/development/verify-availability';
import type { DevelopmentRecipeResult } from '@/seeds/recipes/development';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';

// Today, as `db:reseed:dev` defaults to: the proposal only fills Shifts that
// are still ahead of the real clock, so a fixed past anchor would leave none.
const ANCHOR = today({
  instant: fromDate({ date: new Date() }),
  timeZone: DEVELOPMENT_CHURCH_TIMEZONE,
});
const CHURCH_ADMIN = 'helena.duarte@igreja-semente.test';
/** The key persona whose inbox holds every kind (#1483). */
const INBOX_PERSONA = 'natalia.viana@igreja-semente.test';

/** `type`s, not interfaces: `execute` rows must be index-signature records. */
type CycleRow = {
  id: string;
  name: string;
  state: string;
  starts: string;
  ends: string;
};
type StatusCountRow = { status: string; total: number };
type LeaderInboxRow = {
  email: string;
  led: string[];
  notified: string[] | null;
  read: boolean | null;
};

type InboxRow = {
  id: string;
  kind: NotificationKind;
  data: Record<string, unknown>;
  ministryIds: string[];
  unread: boolean;
  day: string;
};

/**
 * Whether the record a Notification opens, or names, exists in the seeded
 * Church and, where the target is the recipient's own, belongs to them.
 */
function targetQuery(row: InboxRow, userId: string, churchId: string) {
  const text = (key: string) => String(row.data[key]);
  const ownMembership = sql`select mm.id from ministry_membership mm
    join volunteer v on v.id = mm.volunteer_id
    where v.user_id = ${userId} and mm.church_id = ${churchId}`;
  const listedMinistries = (key: string) => sql`(
    select count(*) from jsonb_array_elements(${JSON.stringify(row.data[key])}::jsonb) listed
    where not exists (select 1 from ministry m
      where m.id::text = listed->>'id' and m.church_id = ${churchId})) = 0`;
  switch (row.kind) {
    case 'ministry_invitation':
      return sql`select exists (select 1 from ministry_invitation mi
        join invitation ci on ci.id = mi.church_invitation_id
        join "user" u on u.email = ci.email
        where mi.id::text = ${text('ministryInvitationId')}
          and mi.church_id = ${churchId} and mi.status = 'accepted'
          and u.id = ${userId}) as ok`;
    case 'availability_opened':
    case 'availability_reminder':
      return sql`select exists (select 1 from availability_check ch
        where ch.id::text = ${text('checkId')}
          and ch.cycle_id::text = ${text('cycleId')}
          and ch.ministry_membership_id in (${ownMembership})) as ok`;
    // No recipe seeds Billing's notices (spec #1550): one turning up fails.
    case 'trial_ending':
    case 'module_turned_off':
    case 'member_range_approaching':
    case 'member_range_crossed':
    case 'price_change':
    case 'terms_version':
    case 'module_data_deletion_soon':
    case 'module_data_deletion_week':
    case 'bill_issued':
    case 'payment_confirmed':
    case 'payment_attempt_failed':
    case 'pix_automatic_unavailable':
    case 'payment_method_stopped':
    case 'payment_method_on_file':
    case 'bill_overdue':
    case 'bill_reopened':
    case 'debt_still_owed':
    case 'billing_lock_applied':
    case 'billing_unlocked':
    case 'courtesy_ending':
    case 'bill_waived':
      return sql`select false as ok`;
    // No recipe seeds one (spec #1544); were one seeded, it names its transfer.
    case 'ownership_transfer_started':
    case 'ownership_transfer_completed':
    case 'ownership_transfer_cancelled':
      return sql`select exists (select 1 from ownership_transfer t
        where t.id::text = ${text('ownershipTransferId')}
          and t.church_id = ${churchId}) as ok`;
    case 'schedule_published':
    case 'schedule_updated':
      return sql`select exists (select 1 from cycle c
        where c.id::text = ${text('cycleId')} and c.church_id = ${churchId}) as ok`;
    case 'swap_request':
      return sql`select exists (select 1 from swap_request s
        join shift sh on sh.id = s.shift_id
        join ministry_participation p on p.id = sh.participation_id
        join event e on e.id = p.event_id
        where s.id::text = ${text('swapRequestId')}
          and e.cycle_id::text = ${text('cycleId')}) as ok`;
    case 'swap_request_covered':
      return sql`select exists (select 1 from swap_request s
        where s.id::text = ${text('swapRequestId')}
          and s.church_id = ${churchId}) as ok`;
    case 'swap_request_answered':
    case 'swap_request_placed':
      return sql`select exists (select 1 from assignment a
        join volunteer v on v.id = a.volunteer_id
        where a.id::text = ${text('assignmentId')} and v.user_id = ${userId}) as ok`;
    case 'cycle_ready_to_prepare':
      return sql`select exists (select 1 from cycle c
        where c.id::text = ${text('cycleId')} and c.church_id = ${churchId})
        and ${listedMinistries('ministries')} as ok`;
    case 'event_changed':
      return sql`select exists (select 1 from event e
        where e.id::text = ${text('eventId')}
          and e.cycle_id::text = ${text('cycleId')})
        and ${listedMinistries('ministries')} as ok`;
    case 'event_cancelled':
      return sql`select exists (select 1 from event e
        where e.id::text = ${text('eventId')}
          and e.cycle_id::text = ${text('cycleId')}) as ok`;
    case 'ministry_added':
    case 'ministry_removed':
    case 'ministry_leader_level_changed':
      return sql`select exists (select 1 from ministry_membership mm
        where mm.id::text = ${text('membershipId')}
          and mm.ministry_id::text = ${text('ministryId')}
          and mm.id in (${ownMembership})) as ok`;
  }
}

let phases: ReturnType<typeof createDevelopmentReseedPhases>;
let seeded: DevelopmentRecipeResult;
let upcoming: CycleRow;
let app: FastifyTypedInstance;

beforeAll(async () => {
  await truncateAll();
  // As autovacuum may right after the clear: statistics saying every table is
  // empty, which the seed's bulk load would otherwise leave standing.
  await testDb.execute(sql`analyze`);
  phases = createDevelopmentReseedPhases({
    pool: testDb.$client,
    anchor: ANCHOR,
  });
  seeded = await phases.load();
  await phases.upcoming({ seeded });
  const cycles = await testDb.execute<CycleRow>(sql`
    select id, name, state, start_date::text as starts, end_date::text as ends
    from cycle where start_date = ${addCalendarMonths({ day: ANCHOR, months: 2 })}`);
  [upcoming] = cycles.rows as [CycleRow];

  const root = createCompositionRoot();
  app = await createFastify({
    locale: testLocale,
    errorReporter: testErrorReporter,
  });
  await app.register(
    (instance) =>
      registerControllers({ app: instance, controllers: root.controllers }),
    { prefix: '/api/v1' },
  );
  await app.ready();
}, 180_000);

afterAll(async () => {
  await app.close();
});

interface ChurchAdminRequestInput {
  url: string;
}

/** As the ChurchAdmin, signed in and inside the primary Church. */
async function asChurchAdmin({ url }: ChurchAdminRequestInput) {
  const signIn = await app.inject({
    method: 'POST',
    url: '/api/auth/sign-in/email',
    payload: { email: CHURCH_ADMIN, password: SEED_PERSONA_PASSWORD },
  });
  expect(signIn.statusCode).toBe(200);
  const cookie = signIn.cookies
    .map(({ name, value }) => `${name}=${value}`)
    .join('; ');
  const select = await app.inject({
    method: 'POST',
    url: '/api/v1/active-church/select',
    headers: { cookie },
    payload: { churchId: seeded.church.id },
  });
  expect(select.statusCode, select.body).toBeLessThan(300);
  return app.inject({ method: 'GET', url, headers: { cookie } });
}

async function kidsMinistryId(): Promise<string> {
  const kids = await testDb.execute<{ id: string }>(sql`
    select id from ministry
    where church_id = ${seeded.church.id} and name = 'Kids'`);
  return String(kids.rows[0]?.id);
}

describe('development upcoming Cycle step', () => {
  it("fills the Kids leader's inbox with every kind, read and unread, over several days and Ministries, each pointing at real records", async () => {
    const { rows } = await testDb.execute<InboxRow>(sql`
      select n.id::text as id, n.kind, n.data, n.ministry_ids as "ministryIds",
        n.read_at is null as unread,
        to_char(n.created_at at time zone ${DEVELOPMENT_CHURCH_TIMEZONE}, 'YYYY-MM-DD') as day
      from notification n join "user" u on u.id = n.user_id
      where u.email = ${INBOX_PERSONA} and n.church_id = ${seeded.church.id}
      order by n.created_at, n.id`);

    // Every kind no recipe seeds is left out: the Ownership Transfer three
    // (spec #1544) and Billing's twenty-one notices (specs #1550 to #1552, #1554 and
    // #1555), so development seeds don't change. One of them turning up here fails too.
    const unseededKinds: NotificationKind[] = [
      'ownership_transfer_started',
      'ownership_transfer_completed',
      'ownership_transfer_cancelled',
      'trial_ending',
      'module_turned_off',
      'member_range_approaching',
      'member_range_crossed',
      'price_change',
      'terms_version',
      'module_data_deletion_soon',
      'module_data_deletion_week',
      'bill_issued',
      'payment_confirmed',
      'payment_attempt_failed',
      'pix_automatic_unavailable',
      'payment_method_stopped',
      'payment_method_on_file',
      'bill_overdue',
      'bill_reopened',
      'debt_still_owed',
      'billing_lock_applied',
      'billing_unlocked',
      'courtesy_ending',
      'bill_waived',
    ];
    expect([...new Set(rows.map(({ kind }) => kind))].sort()).toEqual(
      NOTIFICATION_KIND_OPTIONS.filter(
        (kind) => !unseededKinds.includes(kind),
      ).sort(),
    );
    expect(new Set(rows.map(({ unread }) => unread))).toEqual(
      new Set([true, false]),
    );
    expect(new Set(rows.map(({ day }) => day)).size).toBeGreaterThanOrEqual(5);
    expect(
      new Set(rows.flatMap(({ ministryIds }) => ministryIds)).size,
    ).toBeGreaterThanOrEqual(2);

    const [persona] = (
      await testDb.execute<{ id: string }>(sql`
        select id from "user" where email = ${INBOX_PERSONA}`)
    ).rows;
    for (const row of rows) {
      expect(row.ministryIds, `${row.kind} ${row.id}`).toEqual(
        notificationMinistryIds({
          payload: { kind: row.kind, data: row.data } as NotificationPayload,
        }),
      );
      const target = await testDb.execute<{ ok: boolean }>(
        targetQuery(row, String(persona?.id), seeded.church.id),
      );
      expect(target.rows[0]?.ok, `${row.kind} ${row.id}`).toBe(true);
    }
  });

  it('leaves planner statistics counting the rows it loaded, so the first reads plan for them', async () => {
    const stale = await testDb.execute<{ table: string }>(sql`
      select c.relname as table from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'
        and c.reltuples is distinct from (
          xpath('/row/n/text()', query_to_xml(
            format('select count(*) as n from public.%I', c.relname),
            false, true, ''))
        )[1]::text::real
      order by c.relname`);
    expect(stale.rows).toEqual([]);
  });

  it("leaves one open Cycle covering the month two months after the anchor's", () => {
    const lastDay = new Date(
      `${addCalendarMonths({ day: ANCHOR, months: 3 })}T00:00:00Z`,
    );
    lastDay.setUTCDate(0);
    expect(upcoming).toMatchObject({
      state: 'open',
      starts: addCalendarMonths({ day: ANCHOR, months: 2 }),
      ends: lastDay.toISOString().slice(0, 10),
    });
  });

  it('holds only scheduled Events whose every slice asked for availability and assigned nobody', async () => {
    const events = await testDb.execute<StatusCountRow>(sql`
      select status::text as status, count(*)::int as total
      from event where cycle_id = ${upcoming.id} group by status`);
    expect(events.rows).toEqual([
      { status: 'scheduled', total: expect.any(Number) },
    ]);

    const slices = await testDb.execute<StatusCountRow>(sql`
      select p.state::text as status, count(*)::int as total
      from ministry_participation p join event e on e.id = p.event_id
      where e.cycle_id = ${upcoming.id} group by p.state`);
    expect(slices.rows).toEqual([
      { status: 'availability_requested', total: expect.any(Number) },
    ]);

    const assignments = await testDb.execute<{ total: number }>(sql`
      select count(*)::int as total from assignment a
      join ministry_participation p on p.id = a.participation_id
      join event e on e.id = p.event_id
      where e.cycle_id = ${upcoming.id}`);
    expect(assignments.rows).toEqual([{ total: 0 }]);
  });

  it("leaves every active Ministry leader Open's ready-to-prepare notification for the Ministries they lead", async () => {
    const inbox = await testDb.execute<LeaderInboxRow>(sql`
      select u.email,
        array_agg(m.id::text order by m.id) as led,
        (select array_agg(led.value->>'id' order by led.value->>'id')
          from notification n, jsonb_array_elements(n.data->'ministries') led
          where n.user_id = u.id and n.kind = 'cycle_ready_to_prepare'
            and n.data->>'cycleId' = ${upcoming.id}) as notified,
        (select bool_and(n.read_at is not null) from notification n
          where n.user_id = u.id and n.kind = 'cycle_ready_to_prepare') as read
      from ministry_membership mm
      join ministry m on m.id = mm.ministry_id
      join volunteer v on v.id = mm.volunteer_id
      join "user" u on u.id = v.user_id
      join access_grant g on g.user_id = u.id and g.ministry_id = m.id
        and g.role = 'ministry-leader'
      where mm.church_id = ${seeded.church.id} and mm.status = 'active'
        and m.deleted_at is null and v.left_at is null
      group by u.id, u.email order by u.email`);

    expect(inbox.rows.length).toBeGreaterThan(0);
    for (const row of inbox.rows) {
      expect(row.notified, row.email).toEqual(row.led);
      expect(row.read, row.email).toBe(true);
    }
    const notifications = await testDb.execute<{ total: number }>(sql`
      select count(*)::int as total from notification
      where kind = 'cycle_ready_to_prepare'`);
    expect(notifications.rows).toEqual([{ total: inbox.rows.length }]);
  });

  it("records each serving Ministry's ask and gives every eligible member a live check", async () => {
    const asked = await testDb.execute<{ name: string }>(sql`
      select m.name from availability_ask a join ministry m on m.id = a.ministry_id
      where a.cycle_id = ${upcoming.id} order by m.name`);
    const serving = await testDb.execute<{ name: string }>(sql`
      select distinct m.name from ministry_participation p
      join event e on e.id = p.event_id join ministry m on m.id = p.ministry_id
      where e.cycle_id = ${upcoming.id} order by m.name`);
    expect(serving.rows.length).toBeGreaterThan(0);
    expect(asked.rows).toEqual(serving.rows);

    // The ChurchAdmin, added directly before the Ask, was asked like everyone.
    const adminChecks = await testDb.execute<{
      name: string;
      state: string;
    }>(sql`
      select m.name, ch.state::text as state from availability_check ch
      join ministry_membership mv on mv.id = ch.ministry_membership_id
      join ministry m on m.id = mv.ministry_id
      join volunteer v on v.id = mv.volunteer_id
      join "user" u on u.id = v.user_id
      where ch.cycle_id = ${upcoming.id} and u.email = ${CHURCH_ADMIN}
        and ch.withdrawn_at is null
      order by m.name`);
    expect(adminChecks.rows).toEqual([
      { name: 'Kids', state: 'confirmed' },
      { name: 'Projeção', state: 'confirmed' },
    ]);

    expect(
      await availabilityCheckProblems({ db: testDb, anchor: ANCHOR }),
    ).toEqual([]);
  });

  it("opens Kids' Schedule board for the ChurchAdmin", async () => {
    const ministryId = await kidsMinistryId();
    const response = await asChurchAdmin({
      url: `/api/v1/prepare/schedules/${ministryId}/${upcoming.id}`,
    });
    expect(response.statusCode, response.body).toBe(200);
  });

  it('proposes someone for every Kids need, everyone having confirmed', async () => {
    const ministryId = await kidsMinistryId();
    const needs = await testDb.execute<{ total: number }>(sql`
      select coalesce(sum(sr.people_needed), 0)::int as total
      from shift_requirement sr
      join ministry_participation p on p.id = sr.participation_id
      join event e on e.id = p.event_id
      where e.cycle_id = ${upcoming.id} and p.ministry_id = ${ministryId}`);
    const total = needs.rows[0]?.total ?? 0;
    expect(total).toBeGreaterThan(100);

    const response = await asChurchAdmin({
      url: `/api/v1/assign/cycles/${upcoming.id}/assignment-proposal?ministryId=${ministryId}`,
    });
    expect(response.statusCode, response.body).toBe(200);
    const proposal = response.json();
    expect(proposal.additions).toHaveLength(total);
    expect(proposal.gaps).toEqual([]);
    expect(proposal.excludedUnconfirmedCount).toBe(0);
  });
});

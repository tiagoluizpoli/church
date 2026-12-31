import { appConfig } from '@church/app-config';
import {
  accessGrant,
  account,
  actuallyServes,
  assignment,
  availabilityCheck,
  bill,
  billedMonth,
  church,
  churchAddress,
  churchContact,
  churchContactGroup,
  churchLegalProfile,
  churchSlugHistory,
  churchSocialLink,
  cycle,
  event,
  eventTemplate,
  eventTimeBlock,
  invitation,
  member,
  ministry,
  ministryInvitation,
  ministryInvitationRole,
  ministryMembership,
  ministryMembershipRole,
  ministryMembershipTeam,
  ministryParticipation,
  operatorAction,
  organization,
  outboxMessage,
  role,
  sector,
  shift,
  shiftRequirement,
  swapRequest,
  team,
  templateTimeBlock,
  user,
  usuallyServes,
  usualSetup,
  volunteer,
} from '@church/db';
import { parseCalendarDay } from '@lunalabs/time';
import { verifyPassword } from 'better-auth/crypto';
import {
  and,
  asc,
  count,
  countDistinct,
  eq,
  isNotNull,
  isNull,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { expectAssignmentRequirementsToAgree } from './assignment-requirement-contract';
import { NOTIFICATION_KIND_OPTIONS } from '@/main/di/notification-kinds';
import { createFastify } from '@/main/fastify/setup';
import {
  SEED_PERSONA_PASSWORD,
  SEED_PLATFORM_OPERATOR_ID,
} from '@/seeds/blueprints/credentials';
import { deriveSeedId } from '@/seeds/builders/derived-id';
import { verifyDevelopmentGraph } from '@/seeds/development/verify';
import { runSeedRecipe, type SeedWriter } from '@/seeds/recipe';
import {
  createDevelopmentRecipe,
  type DevelopmentRecipeResult,
} from '@/seeds/recipes/development';
import { testDb, truncateAll } from '@/tests/integration/repositories/setup';
import { churchesWithoutOneOwner } from '@/tests/test-support/churches-without-one-owner';
import { churchesWithoutSchedulingOn } from '@/tests/test-support/churches-without-scheduling-on';
import { testErrorReporter } from '@/tests/test-support/error-report-capture';
import { testLocale } from '@/tests/test-support/fastify-locale';
import { InMemoryObjectStorage } from '@/tests/test-support/in-memory-object-storage';
import { countStatementsOf } from '@/tests/test-support/statement-count';
import { storedChurchRole } from '@/tests/test-support/stored-church-role';
import { storedMinistryLevel } from '@/tests/test-support/stored-ministry-level';

const ANCHOR = parseCalendarDay({ value: '2026-03-15' });
/**
 * Statements the development recipe may send, its transaction and `analyze`
 * included (511 when set). Its per-person and per-Assignment rows are written
 * a table at a time, so a new per-row loop (~290 people) breaks the budget.
 */
const SEED_STATEMENT_BUDGET = 600;
/** Kids' own scheduled seats, each asked and confirmed on the swap board. */
const SWAP_BOARD_KIDS_SEATS = 140;
/** One per (published Schedule, Volunteer assigned when it was published). */
const SCHEDULE_PUBLISHED = 237;
/** rafael.moura and joao.pereira never opened theirs. */
const UNREAD_PUBLISHED = 2;

class RollbackSentinel extends Error {}

interface SeedTransactionInput {
  tx: SeedWriter;
}

interface WithRolledBackInput {
  run: (input: SeedTransactionInput) => Promise<void>;
}

/** Runs `run` against the seeded graph, then discards whatever it changed. */
async function withRolledBack({ run }: WithRolledBackInput): Promise<void> {
  await expect(
    testDb.transaction(async (tx) => {
      await run({ tx });
      throw new RollbackSentinel();
    }),
  ).rejects.toBeInstanceOf(RollbackSentinel);
}

interface MinistryMembershipCount {
  ministry: string;
  memberships: number;
}

interface ChurchIdInput {
  churchId: string;
}

async function activeMembershipCounts({
  churchId,
}: ChurchIdInput): Promise<MinistryMembershipCount[]> {
  return await testDb
    .select({ ministry: ministry.name, memberships: count() })
    .from(ministryMembership)
    .innerJoin(ministry, eq(ministry.id, ministryMembership.ministryId))
    .where(
      and(
        eq(ministryMembership.churchId, churchId),
        eq(ministryMembership.status, 'active'),
        isNull(ministryMembership.leftAt),
      ),
    )
    .groupBy(ministry.name)
    .orderBy(ministry.name);
}

/** Whether the raw row `mv` of `ministry_membership` belongs to a leader of that Ministry. */
const leadsInRaw = sql`exists (select 1 from access_grant g
  join volunteer holder on holder.user_id = g.user_id
  where holder.id = mv.volunteer_id and g.ministry_id = mv.ministry_id
    and g.role = 'ministry-leader')`;

interface LeaderCountInput extends ChurchIdInput {
  ministryName: string;
}

async function ministryLeaderCount({
  churchId,
  ministryName,
}: LeaderCountInput): Promise<number> {
  const [row] = await testDb
    .select({ value: count() })
    .from(ministryMembership)
    .innerJoin(ministry, eq(ministry.id, ministryMembership.ministryId))
    .where(
      and(
        eq(ministry.churchId, churchId),
        eq(ministry.name, ministryName),
        eq(storedMinistryLevel, 'leader'),
        eq(ministryMembership.status, 'active'),
      ),
    );
  return row?.value ?? 0;
}

/** `type`s, not interfaces: `execute` rows must be index-signature records. */
type StaffingRow = {
  ministry: string;
  role: string;
  starts: string;
  required: number;
  assigned: number;
};

type TrailRow = {
  email: string;
  ministry: string;
  starts: string;
  status?: string;
  reason?: string | null;
};

type CreatedAuditRow = {
  audits: number;
  assignments: number;
  matching: number;
};

type NotificationCountRow = {
  type: string;
  total: number;
  unread: number;
};

type NotificationRow = {
  email: string;
  type: string;
  title: string;
  body: string;
  inCycle: boolean;
  at: string;
  read: string | null;
};

type MembershipNoticeRow = {
  id: string;
  email: string;
  type: string;
  ministry: string | null;
  namesMinistry: boolean | null;
  actor: string | null;
  level: string | null;
  roles: string[] | null;
  message: string | null;
  membershipStatus: string | null;
  ownMembership: boolean | null;
  at: string;
  read: string | null;
};

type InvitationOfferRow = {
  email: string;
  churchAccess: string | null;
  churchStatus: string;
  ministry: string | null;
  level: string | null;
  ministryStatus: string | null;
  roles: string[] | null;
  inviter: string;
  sent: string;
  expires: string;
  sameExpiry: boolean | null;
  stateAtAnchor: string;
  canceled: string | null;
  canceledBy: string | null;
  cancelReason: string | null;
  declined: string | null;
  declinedBy: string | null;
};

type InvitationAddresseeRow = {
  unpairedOpenOrClosed: number;
  toUsers: number;
  toMembers: number;
};

type InvitationEmailRow = {
  email: string;
  kind: string;
  status: string;
  sent: string | null;
};

type AuditRow = {
  actor: string;
  subject: string;
  action: string;
  reason: string | null;
  at: string;
};

interface TrailPersonInput {
  email: string;
  ministryName: string;
  starts: string;
}

interface MarkInput {
  ministryName: string;
  starts: string;
}

interface SundayInput {
  day: string;
}

interface WednesdayInput extends SundayInput {
  /** The UTC day the 22:00 end falls on. */
  next: string;
}

interface ServedBlocksInput {
  ministryName: string;
  headcounts: string[];
  /** The 08:00 services' needs; null where the Ministry does not serve them. */
  early?: string[] | null;
}

/** A `type`, not an interface: `execute` rows must be index-signature records. */
type CountRow = {
  value: string;
};

interface QueryCountInput {
  query: ReturnType<typeof sql>;
}

async function queryCount({ query }: QueryCountInput): Promise<number> {
  const result = await testDb.execute<CountRow>(query);
  return Number(result.rows[0]?.value ?? 0);
}

/*
 * These queries deliberately restate what `verifyDevelopmentGraph` checks,
 * with the spec's literal numbers: the test is an independent oracle, so one
 * wrong query cannot pass both the verifier and its contract.
 */
describe('development seed recipe', () => {
  let seeded: DevelopmentRecipeResult;
  let loadStatements: number;
  const objectStorage = new InMemoryObjectStorage();

  beforeAll(async () => {
    await truncateAll();
    ({ result: seeded, statements: loadStatements } = await countStatementsOf({
      work: () =>
        runSeedRecipe({
          db: testDb,
          recipe: createDevelopmentRecipe({ anchor: ANCHOR, objectStorage }),
        }),
    }));
  }, 120_000);

  it('loads the whole graph in a bounded number of statements', () => {
    // Each statement is one sequential round trip: 5,603 of them took 168 s
    // against the shared Postgres at ~26 ms, past this file's 120 s hook.
    expect(loadStatements).toBeLessThanOrEqual(SEED_STATEMENT_BUDGET);
  });

  it('issues no Bill: the billing-states recipe holds the Bills (spec #1551)', async () => {
    const [bills] = await testDb.select({ value: count() }).from(bill);
    const [months] = await testDb.select({ value: count() }).from(billedMonth);

    expect({ bills: bills?.value, months: months?.value }).toEqual({
      bills: 0,
      months: 0,
    });
  });

  it('provisions the primary Church in America/Sao_Paulo and a second Church', async () => {
    const churches = await testDb
      .select({ id: organization.id, timezone: church.timezone })
      .from(organization)
      .innerJoin(church, eq(church.id, organization.id));

    expect(churches).toHaveLength(2);
    expect(churches).toEqual(
      expect.arrayContaining([
        { id: seeded.church.id, timezone: 'America/Sao_Paulo' },
        { id: seeded.secondChurch.id, timezone: expect.any(String) },
      ]),
    );
    expect(seeded.anchor).toBe(ANCHOR);
  });

  it("records one Operator Action per seeded Church, its id derived from the Church's", async () => {
    const rows = await testDb
      .select({
        id: operatorAction.id,
        churchId: operatorAction.churchId,
        kind: operatorAction.kind,
        reason: operatorAction.reason,
      })
      .from(operatorAction);

    expect(rows).toHaveLength(2);
    expect(rows).toEqual(
      expect.arrayContaining(
        [seeded.church.id, seeded.secondChurch.id].map((churchId) => ({
          id: deriveSeedId({ kind: 'operator-action', parentIds: [churchId] }),
          churchId,
          kind: 'church_provisioned',
          reason: 'Seed: development recipe',
        })),
      ),
    );
  });

  it('gives the primary Church a website and an accent colour, the second Church neither', async () => {
    const churches = await testDb
      .select({
        id: church.id,
        website: church.website,
        accentColor: church.accentColor,
      })
      .from(church);

    expect(churches).toEqual(
      expect.arrayContaining([
        {
          id: seeded.church.id,
          website: 'https://igreja-semente.test',
          accentColor: '#0f766e',
        },
        { id: seeded.secondChurch.id, website: null, accentColor: null },
      ]),
    );
  });

  it('gives the primary Church social links across networks, several on one, and the second none', async () => {
    const rows = await testDb
      .select()
      .from(churchSocialLink)
      .where(eq(churchSocialLink.churchId, seeded.church.id))
      .orderBy(asc(churchSocialLink.position));

    expect(rows.map((row) => row.network)).toEqual([
      'instagram',
      'youtube',
      'youtube',
      'facebook',
      'telegram',
      'whatsappChannel',
      'instagram',
      'spotify',
    ]);
    expect(rows[1]?.description).toBe('Cultos ao vivo');
    expect(
      await testDb
        .select()
        .from(churchSocialLink)
        .where(eq(churchSocialLink.churchId, seeded.secondChurch.id)),
    ).toEqual([]);
  });

  it('gives the primary Church a public legal profile and the second none', async () => {
    const rows = await testDb.select().from(churchLegalProfile);

    expect(rows).toEqual([
      {
        churchId: seeded.church.id,
        legalName: 'Igreja Semente de Campinas',
        documentType: 'CNPJ',
        documentNumber: '11222333000181',
        isPublic: true,
      },
    ]);
  });

  it('keeps a slug the primary Church gave up, for the old-slug redirect', async () => {
    expect(
      await testDb
        .select({
          slug: churchSlugHistory.slug,
          churchId: churchSlugHistory.churchId,
        })
        .from(churchSlugHistory),
    ).toEqual([{ slug: 'semente-de-campinas', churchId: seeded.church.id }]);
  });

  it('gives the primary Church a pinned Main Address, a labelled second and a private one', async () => {
    const rows = await testDb
      .select()
      .from(churchAddress)
      .where(eq(churchAddress.churchId, seeded.church.id))
      .orderBy(asc(churchAddress.position));

    expect(
      rows.map((row) => [row.label, row.isMain, row.isPublic, row.pinSource]),
    ).toEqual([
      ['Templo', true, true, 'admin'],
      ['Salão anexo', false, true, null],
      ['Célula na casa do Marcos', false, false, null],
    ]);
    expect(rows[0]).toMatchObject({ latitude: -22.9057, cep: '13012100' });
    expect(
      await testDb
        .select()
        .from(churchAddress)
        .where(eq(churchAddress.churchId, seeded.secondChurch.id)),
    ).toEqual([]);
  });

  it('places the public Sunday template blocks, and the Events copied from them, at the seeded addresses', async () => {
    const templateRows = await testDb
      .select({
        label: templateTimeBlock.label,
        place: templateTimeBlock.place,
        address: churchAddress.label,
      })
      .from(templateTimeBlock)
      .leftJoin(
        churchAddress,
        eq(churchAddress.id, templateTimeBlock.placeAddressId),
      )
      .where(
        and(
          eq(templateTimeBlock.churchId, seeded.church.id),
          eq(templateTimeBlock.isPublic, true),
        ),
      )
      .orderBy(asc(templateTimeBlock.startTime), asc(templateTimeBlock.label));
    const copiedWithoutAddress = await testDb
      .select({ id: eventTimeBlock.id })
      .from(eventTimeBlock)
      .innerJoin(
        templateTimeBlock,
        eq(templateTimeBlock.id, eventTimeBlock.sourceTemplateTimeBlockId),
      )
      .where(
        and(
          eq(eventTimeBlock.churchId, seeded.church.id),
          isNotNull(templateTimeBlock.placeAddressId),
          or(
            isNull(eventTimeBlock.placeAddressId),
            ne(eventTimeBlock.placeAddressId, templateTimeBlock.placeAddressId),
          ),
        ),
      );

    expect(templateRows).toEqual([
      { label: 'Culto 08:00', place: null, address: 'Templo' },
      { label: 'Santa Ceia 08:00', place: null, address: 'Templo' },
      { label: 'Culto 10:30', place: null, address: 'Templo' },
      { label: 'Santa Ceia 10:30', place: null, address: 'Templo' },
      { label: 'Culto 18:30', place: null, address: 'Salão anexo' },
      { label: 'Santa Ceia 18:30', place: null, address: 'Salão anexo' },
    ]);
    expect(copiedWithoutAddress).toEqual([]);
  });

  it('gives the primary Church public and private contacts in order, the second none', async () => {
    const contacts = await testDb
      .select({
        churchId: churchContact.churchId,
        value: churchContact.value,
        isPublic: churchContact.isPublic,
      })
      .from(churchContact)
      .orderBy(churchContact.position);

    expect(contacts).toEqual([
      { churchId: seeded.church.id, value: '+5511987654321', isPublic: true },
      {
        churchId: seeded.church.id,
        value: 'contato@igreja-semente.test',
        isPublic: true,
      },
      { churchId: seeded.church.id, value: '+551134567890', isPublic: false },
      {
        churchId: seeded.church.id,
        value: 'louvor@igreja-semente.test',
        isPublic: true,
      },
    ]);
  });

  it('groups some of the primary Church contacts and links and leaves the rest ungrouped', async () => {
    const groups = await testDb
      .select({ name: churchContactGroup.name })
      .from(churchContactGroup)
      .where(eq(churchContactGroup.churchId, seeded.church.id))
      .orderBy(asc(churchContactGroup.position));
    const contactGroups = await testDb
      .select({ group: churchContactGroup.name })
      .from(churchContact)
      .leftJoin(
        churchContactGroup,
        eq(churchContactGroup.id, churchContact.groupId),
      )
      .orderBy(churchContact.position);
    const linkGroups = await testDb
      .select({ group: churchContactGroup.name })
      .from(churchSocialLink)
      .leftJoin(
        churchContactGroup,
        eq(churchContactGroup.id, churchSocialLink.groupId),
      )
      .orderBy(churchSocialLink.position);

    expect(groups.map(({ name }) => name)).toEqual([
      'Pastora Helena',
      'Louvor',
    ]);
    expect(contactGroups.map(({ group }) => group)).toEqual([
      null,
      null,
      'Pastora Helena',
      'Louvor',
    ]);
    expect(linkGroups.map(({ group }) => group)).toEqual([
      null,
      null,
      'Pastora Helena',
      null,
      null,
      null,
      'Louvor',
      null,
    ]);
  });

  it('uploads a logo for the primary Church through the logo pipeline, none for the second', async () => {
    const churches = await testDb
      .select({ id: church.id, logoKey: church.logoKey })
      .from(church);

    const [key] = objectStorage.objects.keys();
    expect(objectStorage.objects.size).toBe(1);
    expect(key).toMatch(
      new RegExp(
        `^public/churches/${seeded.church.id}/logo/[0-9a-f]{64}\\.png$`,
      ),
    );
    expect(objectStorage.objects.get(key ?? '')?.contentType).toBe('image/png');
    expect(churches).toEqual(
      expect.arrayContaining([
        { id: seeded.church.id, logoKey: key },
        { id: seeded.secondChurch.id, logoKey: null },
      ]),
    );
  });

  it('seats 308 Ministry Memberships in the primary Church, two the ChurchAdmin was added to', async () => {
    expect(
      await activeMembershipCounts({ churchId: seeded.church.id }),
    ).toEqual([
      { ministry: 'Estacionamento', memberships: 40 },
      { ministry: 'Intercessão', memberships: 101 },
      { ministry: 'Kids', memberships: 151 },
      { ministry: 'Projeção', memberships: 16 },
    ]);
  });

  it("gives every Ministry Scheduling's part, serving with no Prep or Wrap-up time", async () => {
    const ministries = await queryCount({
      query: sql`select count(*) as value from ministry`,
    });
    const servingParts = await queryCount({
      query: sql`select count(*) as value from ministry_scheduling_settings
        where stop_requested_at is null and prep_minutes = 0 and wrap_up_minutes = 0`,
    });

    expect(ministries).toBe(6);
    expect(servingParts).toBe(6);
  });

  it("declares each primary Ministry's Roles and Sectors", async () => {
    const roles = await testDb
      .select({ ministry: ministry.name, role: role.name })
      .from(role)
      .innerJoin(ministry, eq(ministry.id, role.ministryId))
      .where(eq(role.churchId, seeded.church.id))
      .orderBy(ministry.name, role.name);
    expect(roles).toEqual([
      { ministry: 'Estacionamento', role: 'Orientador de Estacionamento' },
      { ministry: 'Intercessão', role: 'Intercessor' },
      { ministry: 'Kids', role: 'Auxiliar' },
      { ministry: 'Kids', role: 'Líder' },
      { ministry: 'Projeção', role: 'Operador de Projeção' },
      { ministry: 'Recepção', role: 'Recepcionista' },
    ]);

    const sectors = await testDb
      .select({ ministry: ministry.name, sector: sector.name })
      .from(sector)
      .innerJoin(ministry, eq(ministry.id, sector.ministryId))
      .where(eq(sector.churchId, seeded.church.id))
      .orderBy(ministry.name, sector.name);
    expect(sectors).toEqual([
      { ministry: 'Estacionamento', sector: 'Pátio' },
      { ministry: 'Intercessão', sector: 'Sala de Oração' },
      { ministry: 'Kids', sector: 'Kids' },
      { ministry: 'Kids', sector: 'Maternal' },
      { ministry: 'Projeção', sector: 'Kids' },
      { ministry: 'Projeção', sector: 'Templo' },
    ]);

    const [teamRows] = await testDb.select({ value: count() }).from(team);
    const [teamMembershipRows] = await testDb
      .select({ value: count() })
      .from(ministryMembershipTeam);
    expect([teamRows?.value, teamMembershipRows?.value]).toEqual([0, 0]);
  });

  it('gives Kids and Intercessão two Ministry leaders, Projeção and Estacionamento one, Recepção none', async () => {
    const churchId = seeded.church.id;
    for (const ministryName of ['Kids', 'Intercessão']) {
      expect(await ministryLeaderCount({ churchId, ministryName })).toBe(2);
    }
    for (const ministryName of ['Projeção', 'Estacionamento']) {
      expect(await ministryLeaderCount({ churchId, ministryName })).toBe(1);
    }
    expect(
      await ministryLeaderCount({ churchId, ministryName: 'Recepção' }),
    ).toBe(0);
  });

  it('leaves Recepção, with its Role declared, without members for the Membros empty state', async () => {
    expect(
      await queryCount({
        query: sql`select count(*) as value from ${ministryMembership} mv
          join ${ministry} m on m.id = mv.ministry_id
          where m.church_id = ${seeded.church.id} and m.name = 'Recepção'`,
      }),
    ).toBe(0);
  });

  it('shows Ministry Memberships with several Roles and one Ministry leader with none', async () => {
    const multiRole = await queryCount({
      query: sql`select count(*) as value from ${ministryMembership} mv
        where mv.church_id = ${seeded.church.id} and mv.status = 'active'
          and (select count(*) from ${ministryMembershipRole} q
            where q.ministry_membership_id = mv.id) > 1`,
    });
    expect(multiRole).toBeGreaterThanOrEqual(2);

    const roleLess = await testDb.execute<{
      email: string;
      ministry: string;
      level: string;
    }>(sql`
      select u.email, m.name as ministry, 
        case when ${leadsInRaw} then 'leader' else 'volunteer' end as level
      from ${ministryMembership} mv
      join ${ministry} m on m.id = mv.ministry_id
      join ${volunteer} v on v.id = mv.volunteer_id
      join ${user} u on u.id = v.user_id
      where mv.status = 'active' and not exists (select 1 from ${ministryMembershipRole} q
        where q.ministry_membership_id = mv.id)
      order by u.email`);
    expect(roleLess.rows).toEqual([
      {
        email: 'sergio.lacerda@igreja-semente.test',
        ministry: 'Intercessão',
        level: 'leader',
      },
    ]);
  });

  it("qualifies every Ministry Membership only for its own Ministry's Roles and Sectors", async () => {
    expect(
      await queryCount({
        query: sql`select count(*) as value from ${ministryMembership} mv
          where not ${leadsInRaw}
            and not exists (select 1 from ${ministryMembershipRole} q where q.ministry_membership_id = mv.id)`,
      }),
    ).toBe(0);
    expect(
      await queryCount({
        query: sql`select count(*) as value from ${ministryMembershipRole} q
          join ${ministryMembership} mv on mv.id = q.ministry_membership_id
          join ${role} r on r.id = q.role_id
          where r.ministry_id <> mv.ministry_id`,
      }),
    ).toBe(0);

    const [kidsLiderPool] = await testDb
      .select({ value: count() })
      .from(ministryMembershipRole)
      .innerJoin(role, eq(role.id, ministryMembershipRole.roleId))
      .where(and(eq(role.churchId, seeded.church.id), eq(role.name, 'Líder')));
    expect(kidsLiderPool?.value).toBeGreaterThan(2);
  });

  it('deliberately places 20 to 30 Volunteers in more than one Ministry', async () => {
    const crossMinistry = await queryCount({
      query: sql`select count(*) as value from (
          select volunteer_id from ${ministryMembership}
          where status = 'active' and left_at is null
          group by volunteer_id having count(*) > 1
        ) as cross_ministry`,
    });

    expect(crossMinistry).toBeGreaterThanOrEqual(20);
    expect(crossMinistry).toBeLessThanOrEqual(30);
  });

  it('backs every Volunteer and ChurchAdmin with a verified .test User and one credential account', async () => {
    const [volunteers] = await testDb
      .select({ value: countDistinct(volunteer.userId) })
      .from(volunteer);
    expect(volunteers?.value).toBeGreaterThanOrEqual(280);

    const unauthenticatable = await queryCount({
      query: sql`select count(*) as value from ${user} u
        where u.id <> ${SEED_PLATFORM_OPERATOR_ID}
          and (not u.email_verified
            or u.email not like '%.test'
            or (select count(*) from ${account} a
                where a.user_id = u.id and a.provider_id = 'credential'
                  and a.account_id = u.id and a.password is not null) <> 1)`,
    });
    expect(unauthenticatable).toBe(0);

    const hashes = await testDb
      .selectDistinct({ password: account.password })
      .from(account)
      .where(eq(account.providerId, 'credential'));
    for (const { password } of hashes) {
      expect(
        await verifyPassword({
          hash: password ?? '',
          password: SEED_PERSONA_PASSWORD,
        }),
      ).toBe(true);
    }
  });

  it('gives the second Church an authenticatable ChurchAdmin and multi-Church Users who volunteer in only one Church', async () => {
    const [secondAdmin] = await testDb
      .select({ value: count() })
      .from(member)
      .where(
        and(
          eq(member.organizationId, seeded.secondChurch.id),
          eq(storedChurchRole, 'owner'),
        ),
      );
    expect(secondAdmin?.value).toBe(1);

    const multiChurchUsers = await testDb
      .select({ userId: member.userId })
      .from(member)
      .groupBy(member.userId)
      .having(sql`count(distinct ${member.organizationId}) > 1`);
    expect(multiChurchUsers).toHaveLength(4);

    const doubleVolunteers = await testDb
      .select({ userId: volunteer.userId })
      .from(volunteer)
      .where(and(isNull(volunteer.leftAt), eq(volunteer.status, 'active')))
      .groupBy(volunteer.userId)
      .having(sql`count(*) > 1`);
    expect(doubleVolunteers).toEqual([]);

    expect(
      await activeMembershipCounts({ churchId: seeded.secondChurch.id }),
    ).toEqual([{ ministry: 'Kids', memberships: 4 }]);
  });

  it('keeps an Igreja Semente Church Member who volunteers only in Igreja Colheita', async () => {
    const elsewhere = await testDb.execute<{
      email: string;
      memberHere: boolean;
      volunteerHere: boolean;
      volunteersElsewhere: boolean;
    }>(sql`
      select u.email,
        exists (select 1 from ${member} cm where cm.user_id = u.id
          and cm.organization_id = ${seeded.church.id}) as "memberHere",
        exists (select 1 from ${volunteer} v where v.user_id = u.id
          and v.church_id = ${seeded.church.id}) as "volunteerHere",
        exists (select 1 from ${volunteer} v where v.user_id = u.id
          and v.church_id = ${seeded.secondChurch.id} and v.status = 'active'
          and v.left_at is null) as "volunteersElsewhere"
      from ${user} u where u.email = 'vitoria.ribeiro@igreja-colheita.test'`);
    expect(elsewhere.rows).toEqual([
      {
        email: 'vitoria.ribeiro@igreja-colheita.test',
        memberHere: true,
        volunteerHere: false,
        volunteersElsewhere: true,
      },
    ]);
  });

  it('gives every Church with an admin exactly one Owner', async () => {
    expect(await churchesWithoutOneOwner()).toEqual([]);
  });

  it('leaves Volunteer Scheduling on in both Churches', async () => {
    expect(await churchesWithoutSchedulingOn()).toEqual([]);
  });

  it('gives Igreja Semente a second ChurchAdmin who did not redeem its provisioning invitation', async () => {
    const admins = await testDb
      .select({ email: user.email, role: storedChurchRole })
      .from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .where(
        and(
          eq(member.organizationId, seeded.church.id),
          ne(storedChurchRole, 'member'),
        ),
      )
      .orderBy(asc(user.email));
    expect(admins).toEqual([
      { email: 'helena.duarte@igreja-semente.test', role: 'owner' },
      { email: 'silvia.tavares@igreja-semente.test', role: 'admin' },
    ]);

    const silviaInvitations = await testDb
      .select({ value: count() })
      .from(invitation)
      .where(eq(invitation.email, 'silvia.tavares@igreja-semente.test'));
    expect(silviaInvitations[0]?.value).toBe(0);
  });

  it('keeps a signed-in User who belongs to no Church', async () => {
    const churchless = await testDb.execute<{
      email: string;
      memberships: number;
      volunteers: number;
    }>(sql`
      select u.email,
        (select count(*)::int from ${member} cm where cm.user_id = u.id) as memberships,
        (select count(*)::int from ${volunteer} v where v.user_id = u.id) as volunteers
      from ${user} u where u.email = 'lucia.fontes@exemplo.test'`);
    expect(churchless.rows).toEqual([
      { email: 'lucia.fontes@exemplo.test', memberships: 0, volunteers: 0 },
    ]);
  });

  it('keeps every Church-scoped row inside its own Church', async () => {
    expect(
      await queryCount({
        query: sql`select count(*) as value from ${ministryMembership} mv
          join ${volunteer} v on v.id = mv.volunteer_id
          join ${ministry} m on m.id = mv.ministry_id
          where mv.church_id <> v.church_id or mv.church_id <> m.church_id`,
      }),
    ).toBe(0);
    expect(
      await queryCount({
        query: sql`select count(*) as value from ${volunteer} v
          where not exists (select 1 from ${member} cm
            where cm.organization_id = v.church_id and cm.user_id = v.user_id)`,
      }),
    ).toBe(0);
    const [crossChurchRoles] = await testDb
      .select({ value: count() })
      .from(role)
      .innerJoin(ministry, eq(ministry.id, role.ministryId))
      .where(ne(role.churchId, ministry.churchId));
    expect(crossChurchRoles?.value).toBe(0);
  });

  it('names the key sign-in personas it seeded', async () => {
    expect(seeded.keyPersonas.length).toBeGreaterThanOrEqual(5);
    for (const persona of seeded.keyPersonas) {
      const [row] = await testDb
        .select({ id: user.id })
        .from(user)
        .where(eq(user.email, persona.email));
      expect(row, persona.email).toBeDefined();
    }
  });

  it('signs every key persona in through Better Auth with the shared password', async () => {
    const app = await createFastify({
      locale: testLocale,
      errorReporter: testErrorReporter,
    });
    try {
      await app.ready();
      for (const persona of seeded.keyPersonas) {
        const response = await app.inject({
          method: 'POST',
          url: '/api/auth/sign-in/email',
          payload: { email: persona.email, password: SEED_PERSONA_PASSWORD },
        });
        expect(response.statusCode, persona.email).toBe(200);
      }

      const [firstPersona] = seeded.keyPersonas;
      const wrongPassword = await app.inject({
        method: 'POST',
        url: '/api/auth/sign-in/email',
        payload: { email: firstPersona?.email, password: 'not-the-password' },
      });
      expect(wrongPassword.statusCode).toBe(401);
    } finally {
      await app.close();
    }
  });

  it('declares the recurring gatherings as EventTemplates of the primary Church only', async () => {
    const blocks = await testDb
      .select({
        churchId: eventTemplate.churchId,
        template: eventTemplate.name,
        recurrence: eventTemplate.recurrence,
        startTime: templateTimeBlock.startTime,
        endTime: templateTimeBlock.endTime,
      })
      .from(templateTimeBlock)
      .innerJoin(
        eventTemplate,
        eq(eventTemplate.id, templateTimeBlock.templateId),
      )
      .orderBy(eventTemplate.name, templateTimeBlock.order);

    const sunday = {
      churchId: seeded.church.id,
      template: 'Culto de Domingo',
      recurrence: { kind: 'weekly', weekdays: [0] },
    };
    expect(blocks).toEqual([
      { ...sunday, startTime: '08:00:00', endTime: '09:30:00' },
      { ...sunday, startTime: '10:30:00', endTime: '12:30:00' },
      { ...sunday, startTime: '18:30:00', endTime: '20:30:00' },
      {
        churchId: seeded.church.id,
        template: 'Culto de Quarta',
        recurrence: { kind: 'weekly', weekdays: [3] },
        startTime: '20:00:00',
        endTime: '22:00:00',
      },
      {
        churchId: seeded.church.id,
        template: 'Oração do Dia 15',
        recurrence: {
          kind: 'monthly',
          entries: [{ kind: 'dayOfMonth', day: 15 }],
        },
        startTime: '07:00:00',
        endTime: '08:00:00',
      },
      // On the 1st Sunday each service is the Santa Ceia, at the same times.
      ...[
        ['08:00:00', '09:30:00'],
        ['10:30:00', '12:30:00'],
        ['18:30:00', '20:30:00'],
      ].map(([startTime, endTime]) => ({
        churchId: seeded.church.id,
        template: 'Santa Ceia (1º Domingo)',
        recurrence: {
          kind: 'monthly',
          entries: [{ kind: 'nthWeekday', ordinal: 1, weekday: 0 }],
        },
        startTime,
        endTime,
      })),
    ]);
  });

  it('declares every Ministry serving rule per TemplateTimeBlock, Kids not on Sunday at 08:00', async () => {
    const names = new Map<string, string>();
    for (const row of [
      ...(await testDb.select({ id: role.id, name: role.name }).from(role)),
      ...(await testDb
        .select({ id: sector.id, name: sector.name })
        .from(sector)),
    ]) {
      names.set(row.id, row.name);
    }

    const profiles = await testDb
      .select({
        ministry: ministry.name,
        template: eventTemplate.name,
        startTime: templateTimeBlock.startTime,
        serves: usuallyServes.serves,
        shiftSplit: usualSetup.shiftSplit,
        headcounts: usualSetup.headcounts,
      })
      .from(usuallyServes)
      .leftJoin(
        usualSetup,
        and(
          eq(usualSetup.ministryId, usuallyServes.ministryId),
          eq(
            usualSetup.sourceTemplateTimeBlockId,
            usuallyServes.templateTimeBlockId,
          ),
        ),
      )
      .innerJoin(ministry, eq(ministry.id, usuallyServes.ministryId))
      .innerJoin(
        templateTimeBlock,
        eq(templateTimeBlock.id, usuallyServes.templateTimeBlockId),
      )
      .innerJoin(
        eventTemplate,
        eq(eventTemplate.id, templateTimeBlock.templateId),
      )
      .where(eq(usuallyServes.churchId, seeded.church.id))
      .orderBy(ministry.name, eventTemplate.name, templateTimeBlock.order);

    const readable = profiles.map((profile) => ({
      ministry: profile.ministry,
      block: `${profile.template} ${profile.startTime.slice(0, 5)}`,
      serves: profile.serves,
      // A block not served keeps no staffing row: it reads as one empty Shift.
      shiftSplit: profile.shiftSplit ?? { kind: 'equal', count: 1 },
      headcounts: (profile.headcounts ?? []).map((headcount) =>
        [
          headcount.peopleNeeded,
          names.get(headcount.roleId),
          headcount.sectorId ? names.get(headcount.sectorId) : undefined,
        ]
          .filter((part) => part !== undefined)
          .join(' '),
      ),
    }));
    const oneShift = { kind: 'equal', count: 1 };
    const kids = [
      '1 Líder Kids',
      '7 Auxiliar Kids',
      '1 Líder Maternal',
      '3 Auxiliar Maternal',
    ];
    const served = (
      ministryName: string,
      block: string,
      headcounts: string[] | null,
    ) => ({
      ministry: ministryName,
      block,
      serves: headcounts !== null,
      shiftSplit: oneShift,
      headcounts: headcounts ?? [],
    });
    // Each Sunday service, and the Santa Ceia that replaces it on the 1st
    // Sunday, alike; the day-of-month template is declared for every
    // Ministry, served by none. `early`: the 08:00 services' needs.
    const everyBlock = ({
      ministryName,
      headcounts,
      early = headcounts,
    }: ServedBlocksInput) => [
      served(ministryName, 'Culto de Domingo 08:00', early),
      served(ministryName, 'Culto de Domingo 10:30', headcounts),
      served(ministryName, 'Culto de Domingo 18:30', headcounts),
      served(ministryName, 'Culto de Quarta 20:00', headcounts),
      served(ministryName, 'Oração do Dia 15 07:00', null),
      served(ministryName, 'Santa Ceia (1º Domingo) 08:00', early),
      served(ministryName, 'Santa Ceia (1º Domingo) 10:30', headcounts),
      served(ministryName, 'Santa Ceia (1º Domingo) 18:30', headcounts),
    ];

    expect(readable).toEqual([
      ...everyBlock({
        ministryName: 'Estacionamento',
        headcounts: ['4 Orientador de Estacionamento Pátio'],
      }),
      ...everyBlock({
        ministryName: 'Intercessão',
        headcounts: ['8 Intercessor Sala de Oração'],
      }),
      ...everyBlock({ ministryName: 'Kids', headcounts: kids, early: null }),
      ...everyBlock({
        ministryName: 'Projeção',
        headcounts: [
          '1 Operador de Projeção Templo',
          '1 Operador de Projeção Kids',
        ],
        early: ['1 Operador de Projeção Templo'],
      }),
    ]);
  });

  it("materializes the previous complete month and Kids' next month as open Cycles, none in the anchor's", async () => {
    const cycles = await testDb
      .select({
        churchId: cycle.churchId,
        startDate: cycle.startDate,
        endDate: cycle.endDate,
        state: cycle.state,
      })
      .from(cycle)
      .orderBy(cycle.startDate);

    expect(
      cycles.map((cycle) => ({
        ...cycle,
        startDate: cycle.startDate.toISOString().slice(0, 10),
        endDate: cycle.endDate.toISOString().slice(0, 10),
      })),
    ).toEqual([
      {
        churchId: seeded.church.id,
        startDate: '2026-02-01',
        endDate: '2026-02-28',
        state: 'open',
      },
      {
        churchId: seeded.church.id,
        startDate: '2026-04-01',
        endDate: '2026-04-30',
        state: 'open',
      },
    ]);
  });

  it("materializes February's Santa Ceia, Sundays, Wednesdays, the 15th and one manual Encontro Teens, all past", async () => {
    const events = await testDb
      .select({
        title: event.title,
        start: event.start,
        end: event.end,
        status: event.status,
        fromTemplate: sql<boolean>`${event.sourceTemplateId} is not null`,
      })
      .from(event)
      .where(eq(event.cycleId, seeded.historicalCycle.id))
      .orderBy(event.start);

    const sunday = ({ day }: SundayInput) => ({
      title: 'Culto de Domingo',
      start: `2026-02-${day}T11:00:00.000Z`,
      end: `2026-02-${day}T23:30:00.000Z`,
      status: 'past',
      fromTemplate: true,
    });
    const wednesday = ({ day, next }: WednesdayInput) => ({
      title: 'Culto de Quarta',
      start: `2026-02-${day}T23:00:00.000Z`,
      end: `2026-02-${next}T01:00:00.000Z`,
      status: 'past',
      fromTemplate: true,
    });
    expect(
      events.map((row) => ({
        ...row,
        start: row.start.toISOString(),
        end: row.end.toISOString(),
      })),
    ).toEqual([
      // The 1st Sunday is the Santa Ceia alone: it wins every Culto block.
      { ...sunday({ day: '01' }), title: 'Santa Ceia (1º Domingo)' },
      wednesday({ day: '04', next: '05' }),
      sunday({ day: '08' }),
      wednesday({ day: '11', next: '12' }),
      {
        title: 'Oração do Dia 15',
        start: '2026-02-15T10:00:00.000Z',
        end: '2026-02-15T11:00:00.000Z',
        status: 'past',
        fromTemplate: true,
      },
      sunday({ day: '15' }),
      wednesday({ day: '18', next: '19' }),
      sunday({ day: '22' }),
      wednesday({ day: '25', next: '26' }),
      {
        title: 'Encontro Teens',
        start: '2026-02-28T22:00:00.000Z',
        end: '2026-03-01T00:00:00.000Z',
        status: 'past',
        fromTemplate: false,
      },
    ]);

    const [eventTimeBlocks] = await testDb
      .select({
        total: count(),
        fromBlocks: sql<number>`count(${eventTimeBlock.sourceTemplateTimeBlockId})::int`,
      })
      .from(eventTimeBlock)
      .innerJoin(event, eq(event.id, eventTimeBlock.eventId))
      .where(eq(event.cycleId, seeded.historicalCycle.id));
    // Four Sundays of three blocks (the 1st the Santa Ceia's), four Wednesdays,
    // the 15th and the manual Encontro Teens.
    expect(eventTimeBlocks).toEqual({ total: 18, fromBlocks: 17 });
  });

  it('publishes one MinistryParticipation per serving Ministry and Event, Kids not on Sunday at 08:00', async () => {
    const participations = await testDb
      .select({
        ministry: ministry.name,
        state: ministryParticipation.state,
        participations: countDistinct(ministryParticipation.id),
        inclusions: count(actuallyServes.eventTimeBlockId),
      })
      .from(ministryParticipation)
      .innerJoin(ministry, eq(ministry.id, ministryParticipation.ministryId))
      .leftJoin(
        eventTimeBlock,
        eq(eventTimeBlock.eventId, ministryParticipation.eventId),
      )
      .leftJoin(
        actuallyServes,
        and(
          eq(actuallyServes.eventTimeBlockId, eventTimeBlock.id),
          eq(actuallyServes.ministryId, ministryParticipation.ministryId),
        ),
      )
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .where(eq(event.cycleId, seeded.historicalCycle.id))
      .groupBy(ministry.name, ministryParticipation.state)
      .orderBy(ministry.name);
    expect(participations).toEqual([
      {
        ministry: 'Estacionamento',
        state: 'published',
        participations: 8,
        inclusions: 16,
      },
      {
        ministry: 'Intercessão',
        state: 'published',
        participations: 8,
        inclusions: 16,
      },
      {
        ministry: 'Kids',
        state: 'published',
        participations: 8,
        inclusions: 12,
      },
      {
        ministry: 'Projeção',
        state: 'published',
        participations: 9,
        inclusions: 17,
      },
    ]);

    const kidsAtEight = await queryCount({
      query: sql`select count(*) as value from ${actuallyServes} i
        join ${ministry} m on m.id = i.ministry_id
        join ${eventTimeBlock} s on s.id = i.event_time_block_id
        where m.name = 'Kids'
          and to_char(s.start_time at time zone 'America/Sao_Paulo', 'HH24:MI') = '08:00'`,
    });
    expect(kidsAtEight).toBe(0);

    const [shifts] = await testDb
      .select({
        total: count(),
        wholeEventTimeBlock: sql<number>`count(*) filter (where ${shift.startTime} = ${eventTimeBlock.startTime} and ${shift.endTime} = ${eventTimeBlock.endTime})::int`,
      })
      .from(shift)
      .innerJoin(eventTimeBlock, eq(eventTimeBlock.id, shift.eventTimeBlockId))
      .innerJoin(event, eq(event.id, eventTimeBlock.eventId))
      .where(eq(event.cycleId, seeded.historicalCycle.id));
    expect(shifts).toEqual({ total: 61, wholeEventTimeBlock: 61 });
  });

  it('requires each Ministry headcount per Shift, Kids and Projeção on their named Sectors', async () => {
    const requirements = await testDb
      .select({
        ministry: ministry.name,
        role: role.name,
        sector: sector.name,
        peopleNeeded: shiftRequirement.peopleNeeded,
        notes: shiftRequirement.notes,
        shifts: count(),
      })
      .from(shiftRequirement)
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, shiftRequirement.participationId),
      )
      .innerJoin(ministry, eq(ministry.id, ministryParticipation.ministryId))
      .innerJoin(role, eq(role.id, shiftRequirement.roleId))
      .innerJoin(sector, eq(sector.id, shiftRequirement.sectorId))
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .where(eq(event.cycleId, seeded.historicalCycle.id))
      .groupBy(
        ministry.name,
        role.name,
        sector.name,
        shiftRequirement.peopleNeeded,
        shiftRequirement.notes,
      )
      .orderBy(
        ministry.name,
        sector.name,
        role.name,
        shiftRequirement.peopleNeeded,
      );

    expect(requirements).toEqual([
      {
        ministry: 'Estacionamento',
        role: 'Orientador de Estacionamento',
        sector: 'Pátio',
        peopleNeeded: 4,
        notes: null,
        shifts: 16,
      },
      {
        ministry: 'Intercessão',
        role: 'Intercessor',
        sector: 'Sala de Oração',
        peopleNeeded: 8,
        notes: null,
        shifts: 16,
      },
      {
        ministry: 'Kids',
        role: 'Auxiliar',
        sector: 'Kids',
        peopleNeeded: 7,
        notes: null,
        shifts: 12,
      },
      {
        ministry: 'Kids',
        role: 'Líder',
        sector: 'Kids',
        peopleNeeded: 1,
        notes: null,
        shifts: 12,
      },
      {
        ministry: 'Kids',
        role: 'Auxiliar',
        sector: 'Maternal',
        peopleNeeded: 3,
        notes: null,
        shifts: 12,
      },
      {
        ministry: 'Kids',
        role: 'Líder',
        sector: 'Maternal',
        peopleNeeded: 1,
        notes: null,
        shifts: 12,
      },
      {
        ministry: 'Projeção',
        role: 'Operador de Projeção',
        sector: 'Kids',
        peopleNeeded: 1,
        notes: null,
        shifts: 12,
      },
      {
        ministry: 'Projeção',
        role: 'Operador de Projeção',
        sector: 'Templo',
        peopleNeeded: 1,
        notes: null,
        shifts: 17,
      },
    ]);
  });

  it('staffs every published requirement in full except the one declared shortfall', async () => {
    await expectAssignmentRequirementsToAgree();
    const [totals] = await testDb
      .select({
        required: sql<number>`sum(${shiftRequirement.peopleNeeded})::int`,
      })
      .from(shiftRequirement)
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, shiftRequirement.participationId),
      )
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .where(eq(event.cycleId, seeded.historicalCycle.id));
    expect(totals?.required).toBe(365);

    const statuses = await testDb
      .select({ status: assignment.status, value: count() })
      .from(assignment)
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, assignment.participationId),
      )
      .innerJoin(event, eq(event.id, ministryParticipation.eventId))
      .where(eq(event.cycleId, seeded.historicalCycle.id))
      .groupBy(assignment.status)
      .orderBy(assignment.status);
    expect(statuses).toEqual([{ status: 'pending', value: 364 }]);

    // Every Assignment staffs its named requirement, including same-Role Sectors.
    const result = await testDb.execute<StaffingRow>(sql`
      select m.name as ministry, r.name as role,
        to_char(sh.start_time at time zone 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI') as starts,
        sum(sr.people_needed)::int as required,
        (select count(*) from ${assignment} a
          where a.shift_requirement_id = sr.id
            and a.status in ('draft', 'pending'))::int as assigned
      from ${shiftRequirement} sr
      join ${shift} sh on sh.id = sr.shift_id
      join ${ministryParticipation} p on p.id = sr.participation_id
      join ${ministry} m on m.id = p.ministry_id
      join ${role} r on r.id = sr.role_id
      join ${event} e on e.id = p.event_id
      where e.cycle_id = ${seeded.historicalCycle.id}
      group by m.name, r.name, sh.start_time, sr.id`);
    expect(result.rows.filter((row) => row.assigned !== row.required)).toEqual([
      {
        ministry: 'Estacionamento',
        role: 'Orientador de Estacionamento',
        starts: '2026-02-25 20:00',
        required: 4,
        assigned: 3,
      },
    ]);
  });

  it('never assigns an unqualified, double-booked or unavailable Volunteer', async () => {
    expect(
      await queryCount({
        query: sql`select count(*) as value from ${assignment} a
          join ${ministryParticipation} p on p.id = a.participation_id
          where a.status in ('draft', 'pending')
            and not exists (select 1 from ${ministryMembership} mv
              join ${ministryMembershipRole} q on q.ministry_membership_id = mv.id
              where mv.volunteer_id = a.volunteer_id and mv.ministry_id = p.ministry_id
                and mv.status = 'active' and q.role_id = a.role_id)`,
      }),
    ).toBe(0);
    expect(
      await queryCount({
        query: sql`select count(*) as value from ${assignment} a
          join ${shift} s on s.id = a.shift_id
          join ${assignment} b on b.volunteer_id = a.volunteer_id and b.id < a.id
          join ${shift} t on t.id = b.shift_id
          where a.status in ('draft', 'pending')
            and b.status in ('draft', 'pending')
            and s.start_time < t.end_time and t.start_time < s.end_time`,
      }),
    ).toBe(0);
    expect(
      await queryCount({
        query: sql`select count(*) as value from ${assignment} a
          join ${ministryMembership} mv on mv.volunteer_id = a.volunteer_id
          join ${availabilityCheck} c on c.ministry_membership_id = mv.id
          join unavailable_shift u on u.availability_check_id = c.id
          where a.status in ('draft', 'pending')
            and u.shift_id = a.shift_id`,
      }),
    ).toBe(0);
  });

  it('keeps a trail of unavailability, a resolved overlap, replacements and cross-Ministry service', async () => {
    const [checks] = await testDb
      .select({
        total: count(),
        confirmed: sql<number>`count(*) filter (where ${availabilityCheck.state} = 'confirmed')::int`,
      })
      .from(availabilityCheck)
      .where(eq(availabilityCheck.cycleId, seeded.historicalCycle.id));
    expect(checks).toEqual({ total: 305, confirmed: 305 });

    const unavailableShifts = await testDb.execute<TrailRow>(sql`
      select u.email, m.name as ministry,
        to_char(s.start_time at time zone 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI') as starts
      from unavailable_shift a
      join ${shift} s on s.id = a.shift_id
      join ${ministryParticipation} p on p.id = s.participation_id
      join ${ministry} m on m.id = p.ministry_id
      join ${availabilityCheck} c on c.id = a.availability_check_id
      join ${ministryMembership} mv on mv.id = c.ministry_membership_id
      join ${volunteer} v on v.id = mv.volunteer_id
      join ${user} u on u.id = v.user_id
      where u.email in ('rafael.moura@igreja-semente.test', 'bruno.dias@igreja-semente.test')
        and s.start_time < '2026-02-09T00:00:00Z'
      order by starts, email, ministry`);
    // Bruno serves Projeção and Maternal: at every gathering both serve he is
    // unavailable on one side, the side he does not serve on, and otherwise
    // his second Ministry on odd weeks and his first on even ones.
    const bruno = ({ ministryName, starts }: MarkInput) => ({
      email: 'bruno.dias@igreja-semente.test',
      ministry: ministryName,
      starts,
    });
    expect(unavailableShifts.rows).toEqual([
      bruno({ ministryName: 'Kids', starts: '2026-02-01 10:30' }),
      bruno({ ministryName: 'Projeção', starts: '2026-02-01 18:30' }),
      bruno({ ministryName: 'Kids', starts: '2026-02-04 20:00' }),
      bruno({ ministryName: 'Projeção', starts: '2026-02-08 10:30' }),
      {
        email: 'rafael.moura@igreja-semente.test',
        ministry: 'Kids',
        starts: '2026-02-08 10:30',
      },
      bruno({ ministryName: 'Projeção', starts: '2026-02-08 18:30' }),
      {
        email: 'rafael.moura@igreja-semente.test',
        ministry: 'Kids',
        starts: '2026-02-08 18:30',
      },
    ]);

    // Rafael's two whole-day unavailable shifts plus one side of every overlapping pair of
    // the 25 cross-Ministry Volunteers' Shifts: with Kids off Sunday 08:00
    // and Intercessão and Estacionamento off Saturday, 12 pairs for each
    // pairing with Kids and 16 for every other, 324 in all.
    expect(
      await queryCount({
        query: sql`select count(*) as value from unavailable_shift`,
      }),
    ).toBe(326);
    // the former confirmation operation refuses (flag off) while two unmarked Shifts
    // of different Ministries a Volunteer answers for intersect.
    expect(
      await queryCount({
        query: sql`with unmarked as (
            select mv.volunteer_id, mv.ministry_id, s.start_time, s.end_time
            from ${availabilityCheck} c
            join ${ministryMembership} mv on mv.id = c.ministry_membership_id
            join ${ministryParticipation} p on p.ministry_id = mv.ministry_id
            join ${event} e on e.id = p.event_id and e.cycle_id = c.cycle_id
            join ${shift} s on s.participation_id = p.id
            where not exists (select 1 from unavailable_shift u
              where u.availability_check_id = c.id and u.shift_id = s.id))
          select count(*) as value from unmarked a join unmarked b
            on a.volunteer_id = b.volunteer_id and a.ministry_id < b.ministry_id
            and a.start_time < b.end_time and b.start_time < a.end_time`,
      }),
    ).toBe(0);

    const trail = await testDb.execute<TrailRow>(sql`
      select u.email, m.name as ministry,
        to_char(s.start_time at time zone 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI') as starts,
        a.status, a.reason
      from ${assignment} a
      join ${shift} s on s.id = a.shift_id
      join ${ministryParticipation} p on p.id = a.participation_id
      join ${ministry} m on m.id = p.ministry_id
      join ${volunteer} v on v.id = a.volunteer_id
      join ${user} u on u.id = v.user_id
      where (split_part(u.email, '@', 1),
          to_char(s.start_time at time zone 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI'))
        in (values ('bruno.dias', '2026-02-01 10:30'), ('bruno.dias', '2026-02-01 18:30'),
          ('rafael.moura', '2026-02-08 10:30'), ('rafael.moura', '2026-02-08 18:30'),
          ('joao.pereira', '2026-02-11 20:00'), ('daniel.moreira', '2026-02-11 20:00'))
      order by starts, ministry, email`);
    const row = ({ email, ministryName, starts }: TrailPersonInput) => ({
      email: `${email}@igreja-semente.test`,
      ministry: ministryName,
      starts,
    });
    expect(trail.rows).toEqual([
      {
        ...row({
          email: 'bruno.dias',
          ministryName: 'Projeção',
          starts: '2026-02-01 10:30',
        }),
        status: 'pending',
        reason: null,
      },
      {
        ...row({
          email: 'bruno.dias',
          ministryName: 'Kids',
          starts: '2026-02-01 18:30',
        }),
        status: 'pending',
        reason: null,
      },
      {
        ...row({
          email: 'joao.pereira',
          ministryName: 'Intercessão',
          starts: '2026-02-11 20:00',
        }),
        status: 'pending',
        reason: null,
      },
      // The leader reassigned João's Projeção post to Daniel: the product
      // deletes the old row and keeps the reason on the new one.
      {
        ...row({
          email: 'daniel.moreira',
          ministryName: 'Projeção',
          starts: '2026-02-11 20:00',
        }),
        status: 'pending',
        reason: 'Já escalado na Intercessão neste culto',
      },
    ]);

    // Every Assignment carries the `created` audit the assign flow writes,
    // by the leader who assigned it, when it was assigned.
    const [created] = await testDb
      .execute<CreatedAuditRow>(sql`
      select count(*)::int as audits,
        (select count(*)::int from ${assignment} x
          join ${ministryParticipation} xp on xp.id = x.participation_id
          join ${event} xe on xe.id = xp.event_id
          where xe.cycle_id = ${seeded.historicalCycle.id}) as assignments,
        count(*) filter (where au.actor_id = a.assigned_by
          and au.timestamp = a.assigned_at)::int as matching
      from assignment_audit au
      join ${assignment} a on a.id = au.assignment_id
      join ${ministryParticipation} p on p.id = a.participation_id
      join ${event} e on e.id = p.event_id
      where au.action = 'created' and e.cycle_id = ${seeded.historicalCycle.id}`)
      .then((result) => result.rows);
    expect(created).toEqual({ audits: 364, assignments: 364, matching: 364 });

    const audits = await testDb.execute<AuditRow>(sql`
      select actor.email as actor, subject.email as subject, au.action, au.reason,
        to_char(au.timestamp at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI"Z"') as at
      from assignment_audit au
      join ${user} actor on actor.id = au.actor_id
      join ${assignment} a on a.id = au.assignment_id
      join ${volunteer} v on v.id = a.volunteer_id
      join ${user} subject on subject.id = v.user_id
      join ${ministryParticipation} p on p.id = a.participation_id
      join ${event} e on e.id = p.event_id
      where au.timestamp <> '2026-01-27T13:00:00Z'
        and e.cycle_id = ${seeded.historicalCycle.id}
      order by au.timestamp, au.action`);
    expect(audits.rows).toEqual([
      {
        actor: 'ana.almeida@igreja-semente.test',
        subject: 'daniel.moreira@igreja-semente.test',
        action: 'created',
        reason: 'Já escalado na Intercessão neste culto',
        at: '2026-02-09T13:00Z',
      },
      {
        actor: 'ana.almeida@igreja-semente.test',
        subject: 'daniel.moreira@igreja-semente.test',
        action: 'updated',
        reason: 'Já escalado na Intercessão neste culto',
        at: '2026-02-09T13:00Z',
      },
    ]);

    const crossMinistryServers = await queryCount({
      query: sql`select count(*) as value from (
          select a.volunteer_id from ${assignment} a
          join ${ministryParticipation} p on p.id = a.participation_id
          where a.status = 'pending'
          group by a.volunteer_id having count(distinct p.ministry_id) > 1
        ) as cross_ministry`,
    });
    expect(crossMinistryServers).toBeGreaterThanOrEqual(2);
  });

  it('leaves the member inbox Notifications publishing wrote', async () => {
    const byKind = await testDb.execute<NotificationCountRow>(sql`
      select kind as type, count(*)::int as total,
        count(*) filter (where read_at is null)::int as unread
      from notification where kind = 'schedule_published'
        and data->>'cycleId' = ${seeded.historicalCycle.id}
      group by kind`);
    expect(byKind.rows).toEqual([
      {
        type: 'schedule_published',
        total: SCHEDULE_PUBLISHED,
        unread: UNREAD_PUBLISHED,
      },
    ]);

    // Every inbox kind is seeded (#1483); the dropped assignment kinds never are.
    expect(
      await queryCount({
        query: sql`select count(*) as value from notification
          where kind not in (${sql.join(
            NOTIFICATION_KIND_OPTIONS.map((kind) => sql`${kind}`),
            sql`, `,
          )})`,
      }),
    ).toBe(0);

    // Every originally assigned Volunteer has a Schedule-wide notification.
    expect(
      await queryCount({
        query: sql`select count(*) as value from (
            select distinct e.cycle_id, p.ministry_id, a.volunteer_id from ${assignment} a
            join ${ministryParticipation} p on p.id = a.participation_id
            join ${event} e on e.id = p.event_id
            where a.assigned_at = '2026-01-27T13:00:00Z') as assigned
          where not exists (select 1 from notification n
            join ${volunteer} v on v.user_id = n.user_id
            where n.data->>'cycleId' = assigned.cycle_id::text
              and n.data->>'ministryId' = assigned.ministry_id::text
              and v.id = assigned.volunteer_id and n.kind = 'schedule_published')`,
      }),
    ).toBe(0);

    const published = await testDb.execute<NotificationRow>(sql`
      select u.email, n.kind as type, 'Culto de Quarta' as title,
        n.data->>'ministryName' as body,
        (n.data->>'cycleId') = e.cycle_id::text as "inCycle",
        to_char(n.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI"Z"') as at,
        to_char(n.read_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI"Z"') as read
      from notification n
      join ${user} u on u.id = n.user_id
      join ${event} e on e.cycle_id::text = n.data->>'cycleId'
      where n.kind = 'schedule_published' and n.data->>'ministryName' = 'Intercessão'
        and e.start = '2026-02-18T23:00:00Z'
        and exists (select 1 from jsonb_array_elements(n.data->'shifts') line where line->>'eventTitle' = e.title)
        and u.email in ('isabela.medeiros@igreja-semente.test', 'vanessa.campos@igreja-semente.test')`);
    expect(published.rows).toEqual([
      {
        email: 'isabela.medeiros@igreja-semente.test',
        type: 'schedule_published',
        title: 'Culto de Quarta',
        body: 'Intercessão',
        inCycle: true,
        at: '2026-01-28T21:00Z',
        read: '2026-01-29T11:00Z',
      },
    ]);
  });

  it('tells members of direct adds, removals and a level change in their inbox', async () => {
    const notices = await testDb.execute<MembershipNoticeRow>(sql`
      select n.id::text as id, u.email, n.kind as type, m.name as ministry,
        n.data->>'ministryName' = m.name as "namesMinistry",
        n.data->>'actorName' as actor,
        n.data->>'ministryAccessLevel' as level,
        n.data->'roleNames' as roles,
        n.data->>'message' as message,
        mv.status::text as "membershipStatus",
        v.user_id = n.user_id as "ownMembership",
        to_char(n.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI"Z"') as at,
        to_char(n.read_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI"Z"') as read
      from notification n
      join ${user} u on u.id = n.user_id
      left join ${ministry} m on m.id::text = n.data->>'ministryId'
      left join ${ministryMembership} mv on mv.id::text = n.data->>'membershipId'
        and mv.ministry_id = m.id
      left join ${volunteer} v on v.id = mv.volunteer_id
      where n.kind in ('ministry_added', 'ministry_removed', 'ministry_leader_level_changed')
      order by u.email, n.created_at desc`);
    const helena = {
      email: 'helena.duarte@igreja-semente.test',
      type: 'ministry_added',
      namesMinistry: true,
      level: 'volunteer',
      message: null,
      membershipStatus: 'active',
      ownMembership: true,
    };
    expect(notices.rows).toEqual([
      {
        ...helena,
        id: 'e682ecd8-5aa5-8581-89bc-216ee150ad24',
        ministry: 'Projeção',
        actor: 'Ana Almeida',
        roles: ['Operador de Projeção'],
        at: '2026-03-14T15:00Z',
        read: null,
      },
      {
        ...helena,
        id: '1ee82564-dfca-8e2d-84ed-70a561b2d5fe',
        ministry: 'Kids',
        actor: 'Natália Viana',
        roles: ['Auxiliar'],
        at: '2026-03-13T15:00Z',
        read: '2026-03-14T15:00Z',
      },
      {
        id: 'b5402984-d1b8-8e6c-baf6-2093e82ab252',
        email: 'natalia.viana@igreja-semente.test',
        type: 'ministry_leader_level_changed',
        ministry: 'Kids',
        namesMinistry: true,
        actor: null,
        level: 'leader',
        roles: null,
        message: null,
        membershipStatus: 'active',
        ownMembership: true,
        at: '2026-03-12T15:00Z',
        read: null,
      },
      // The inbox persona's second Ministry: added, then removed (#1483).
      {
        id: '11e399bc-c701-8ee2-b635-5aa67ea7a2d5',
        email: 'natalia.viana@igreja-semente.test',
        type: 'ministry_removed',
        ministry: 'Estacionamento',
        namesMinistry: true,
        actor: 'Fábio Viana',
        level: null,
        roles: null,
        message: 'Obrigado pela ajuda! O Kids precisa mais de você agora.',
        membershipStatus: 'inactive',
        ownMembership: true,
        at: '2026-03-10T19:00Z',
        read: null,
      },
      {
        id: 'a868b3c9-9b39-8af7-9fba-256961039185',
        email: 'natalia.viana@igreja-semente.test',
        type: 'ministry_added',
        ministry: 'Estacionamento',
        namesMinistry: true,
        actor: 'Fábio Viana',
        level: 'volunteer',
        roles: ['Orientador de Estacionamento'],
        message: null,
        membershipStatus: 'inactive',
        ownMembership: true,
        at: '2026-03-03T13:00Z',
        read: '2026-03-04T10:30Z',
      },
      {
        id: 'bb3f922c-4693-87e4-a9e9-7a33b5c7ed43',
        email: 'rafael.moura@igreja-semente.test',
        type: 'ministry_removed',
        ministry: 'Estacionamento',
        namesMinistry: true,
        actor: 'Fábio Viana',
        level: null,
        roles: null,
        message:
          'Obrigado por servir no estacionamento! Agora o Kids precisa mais de você.',
        membershipStatus: 'inactive',
        ownMembership: true,
        at: '2026-03-11T15:00Z',
        read: null,
      },
    ]);

    // The ChurchAdmin joined directly: no Ministry Invitation, and none to an
    // existing member anywhere, is left.
    expect(
      await queryCount({
        query: sql`select count(*) as value from ${ministryInvitation} mi
          where mi.church_invitation_id is null`,
      }),
    ).toBe(0);
    // The one Ministry Invitation notice is the inbox persona's, over the
    // accepted pair she joined the Church through (#1483).
    expect(
      await queryCount({
        query: sql`select count(*) as value from notification n
          join ${user} u on u.id = n.user_id
          where n.kind = 'ministry_invitation'`,
      }),
    ).toBe(1);
    expect(
      await queryCount({
        query: sql`select count(*) as value from notification n
          join ${user} u on u.id = n.user_id
          join ${ministryInvitation} mi on mi.id::text = n.data->>'ministryInvitationId'
          join ${invitation} ci on ci.id = mi.church_invitation_id
          where n.kind = 'ministry_invitation' and mi.status = 'accepted'
            and ci.status = 'accepted' and ci.email = u.email
            and u.email = 'natalia.viana@igreja-semente.test'`,
      }),
    ).toBe(1);
  });

  it('seeds Igreja Semente invitations in every state Convites shows', async () => {
    // At the anchor's noon in America/Sao_Paulo, the reseed's own "now".
    const anchorNoon = '2026-03-15T15:00:00Z';
    const offers = await testDb.execute<InvitationOfferRow>(sql`
      select ci.email, coalesce(ci.offered_access_role, 'member') as "churchAccess", ci.status as "churchStatus",
        m.name as ministry, mi.ministry_access_level::text as level,
        mi.status::text as "ministryStatus",
        (select array_agg(r.name order by r.name) from ${ministryInvitationRole} mir
          join ${role} r on r.id = mir.role_id
          where mir.ministry_invitation_id = mi.id) as roles,
        inviter.email as inviter,
        to_char(ci.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI"Z"') as sent,
        to_char(ci.expires_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI"Z"') as expires,
        mi.expires_at = ci.expires_at as "sameExpiry",
        case
          when coalesce(mi.status::text, ci.status) in ('canceled', 'rejected') then 'closed'
          when ci.expires_at <= ${anchorNoon}::timestamptz then 'expired'
          else 'pending'
        end as "stateAtAnchor",
        to_char(coalesce(mi.canceled_at, ci.canceled_at) at time zone 'UTC',
          'YYYY-MM-DD"T"HH24:MI"Z"') as canceled,
        canceler.email as "canceledBy",
        coalesce(mi.cancel_reason, ci.cancel_reason)::text as "cancelReason",
        to_char(coalesce(mi.declined_at, ci.declined_at) at time zone 'UTC',
          'YYYY-MM-DD"T"HH24:MI"Z"') as declined,
        ci.declined_by_id as "declinedBy"
      from ${invitation} ci
      left join ${ministryInvitation} mi on mi.church_invitation_id = ci.id
      left join ${ministry} m on m.id = mi.ministry_id
      join ${user} inviter on inviter.id = coalesce(mi.inviter_id, ci.inviter_id)
      left join ${user} canceler
        on canceler.id = coalesce(mi.canceled_by_id, ci.canceled_by_id)
      where ci.organization_id = ${seeded.church.id} and ci.status <> 'accepted'
      order by ci.expires_at, ci.email`);

    const open = {
      canceled: null,
      canceledBy: null,
      cancelReason: null,
      declined: null,
      declinedBy: null,
    };
    expect(offers.rows).toEqual([
      {
        email: 'fabio.lima@convidados.test',
        churchAccess: 'member',
        churchStatus: 'pending',
        ministry: 'Estacionamento',
        level: 'volunteer',
        ministryStatus: 'pending',
        roles: ['Orientador de Estacionamento'],
        inviter: 'fabio.viana@igreja-semente.test',
        sent: '2026-03-05T15:00Z',
        expires: '2026-03-12T15:00Z',
        sameExpiry: true,
        stateAtAnchor: 'expired',
        ...open,
      },
      {
        email: 'otavio.reis@convidados.test',
        churchAccess: 'member',
        churchStatus: 'rejected',
        ministry: 'Kids',
        level: 'volunteer',
        ministryStatus: 'rejected',
        roles: ['Auxiliar'],
        inviter: 'natalia.viana@igreja-semente.test',
        sent: '2026-03-07T15:00Z',
        expires: '2026-03-14T15:00Z',
        sameExpiry: true,
        stateAtAnchor: 'closed',
        ...open,
        declined: '2026-03-11T15:00Z',
      },
      {
        email: 'bruna.campos@convidados.test',
        churchAccess: 'member',
        churchStatus: 'pending',
        ministry: 'Kids',
        level: 'volunteer',
        ministryStatus: 'pending',
        roles: ['Auxiliar'],
        inviter: 'natalia.viana@igreja-semente.test',
        sent: '2026-03-09T15:00Z',
        expires: '2026-03-16T15:00Z',
        sameExpiry: true,
        stateAtAnchor: 'pending',
        ...open,
      },
      {
        email: 'larissa.prado@convidados.test',
        churchAccess: 'member',
        churchStatus: 'canceled',
        ministry: 'Intercessão',
        level: 'volunteer',
        ministryStatus: 'canceled',
        roles: ['Intercessor'],
        inviter: 'helena.duarte@igreja-semente.test',
        sent: '2026-03-10T15:00Z',
        expires: '2026-03-17T15:00Z',
        sameExpiry: true,
        stateAtAnchor: 'closed',
        ...open,
        canceled: '2026-03-14T15:00Z',
        canceledBy: 'helena.duarte@igreja-semente.test',
        cancelReason: 'manual',
      },
      {
        email: 'diego.nunes@convidados.test',
        churchAccess: 'member',
        churchStatus: 'pending',
        ministry: 'Projeção',
        level: 'leader',
        ministryStatus: 'pending',
        roles: ['Operador de Projeção'],
        inviter: 'helena.duarte@igreja-semente.test',
        sent: '2026-03-13T15:00Z',
        expires: '2026-03-20T15:00Z',
        sameExpiry: true,
        stateAtAnchor: 'pending',
        ...open,
      },
      {
        email: 'renata.alves@convidados.test',
        churchAccess: 'admin',
        churchStatus: 'pending',
        ministry: null,
        level: null,
        ministryStatus: null,
        roles: null,
        inviter: 'helena.duarte@igreja-semente.test',
        sent: '2026-03-14T15:00Z',
        expires: '2026-03-21T15:00Z',
        sameExpiry: null,
        stateAtAnchor: 'pending',
        ...open,
      },
    ]);
  });

  it('pairs every unaccepted Ministry Invitation and addresses none to a User or Church Member', async () => {
    const [addressees] = (
      await testDb.execute<InvitationAddresseeRow>(sql`
        select
          (select count(*)::int from ${ministryInvitation} mi
            where mi.status <> 'accepted' and mi.church_invitation_id is null)
            as "unpairedOpenOrClosed",
          (select count(*)::int from ${invitation} ci
            join ${user} u on u.email = lower(ci.email)
            where ci.status <> 'accepted') as "toUsers",
          (select count(*)::int from ${invitation} ci
            join ${user} u on u.email = lower(ci.email)
            join ${member} cm on cm.user_id = u.id
              and cm.organization_id = ci.organization_id
            where ci.status <> 'accepted') as "toMembers"`)
    ).rows;
    expect(addressees).toEqual({
      unpairedOpenOrClosed: 0,
      toUsers: 0,
      toMembers: 0,
    });
  });

  it('records the sent invitation email behind each seeded offer', async () => {
    const emails = await testDb.execute<InvitationEmailRow>(sql`
      select ci.email, o.kind::text as kind, o.status::text as status,
        to_char(o.sent_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI"Z"') as sent
      from ${invitation} ci
      join ${outboxMessage} o on o.church_id = ci.organization_id
        and coalesce(o.payload->>'ministryInvitationId',
          o.payload->>'churchInvitationId') = coalesce(
            (select mi.id::text from ${ministryInvitation} mi
              where mi.church_invitation_id = ci.id), ci.id)
      where ci.organization_id = ${seeded.church.id} and ci.status <> 'accepted'
      order by ci.email`);
    expect(emails.rows).toEqual([
      {
        email: 'bruna.campos@convidados.test',
        kind: 'invitation.chained',
        status: 'sent',
        sent: '2026-03-09T15:01Z',
      },
      {
        email: 'diego.nunes@convidados.test',
        kind: 'invitation.chained',
        status: 'sent',
        sent: '2026-03-13T15:01Z',
      },
      {
        email: 'fabio.lima@convidados.test',
        kind: 'invitation.chained',
        status: 'sent',
        sent: '2026-03-05T15:01Z',
      },
      {
        email: 'larissa.prado@convidados.test',
        kind: 'invitation.chained',
        status: 'sent',
        sent: '2026-03-10T15:01Z',
      },
      {
        email: 'otavio.reis@convidados.test',
        kind: 'invitation.chained',
        status: 'sent',
        sent: '2026-03-07T15:01Z',
      },
      {
        email: 'renata.alves@convidados.test',
        kind: 'invitation.church-bootstrap',
        status: 'sent',
        sent: '2026-03-14T15:01Z',
      },
    ]);
  });

  it("publishes only Kids' Schedule for the month after the anchor's, staffed and told", async () => {
    const rows = await testDb.execute<{
      ministry: string;
      state: string;
      participations: number;
      assigned: number;
      untold: number;
    }>(sql`
      select m.name as ministry, p.state,
        count(distinct p.id)::int as participations,
        count(distinct a.id)::int as assigned,
        count(distinct a.id) filter (where not exists (
          select 1 from schedule_last_told t, jsonb_array_elements(t.assignments) line
          where t.volunteer_id = a.volunteer_id and t.cycle_id = c.id
            and line->>'assignmentId' = a.id::text))::int as untold
      from ${cycle} c
      join ${event} e on e.cycle_id = c.id
      join ${ministryParticipation} p on p.event_id = e.id
      join ${ministry} m on m.id = p.ministry_id
      left join ${assignment} a on a.participation_id = p.id
      where c.start_date = '2026-04-01' and c.end_date = '2026-04-30' and c.state = 'open'
      group by m.name, p.state`);
    expect(rows.rows).toEqual([
      {
        ministry: 'Kids',
        state: 'published',
        participations: expect.any(Number),
        assigned: expect.any(Number),
        untold: 0,
      },
    ]);
    expect(rows.rows[0]?.participations).toBeGreaterThan(0);
    expect(rows.rows[0]?.assigned).toBeGreaterThan(0);
  });

  /** The Kids board's Swap requests, oldest raise first. */
  async function kidsSwapRequests() {
    const rows = await testDb.execute<{
      id: string;
      status: string;
      note: string;
      assignmentId: string;
      assignmentExists: boolean;
      requester: string;
      looker: string | null;
      closer: string | null;
      replacement: string | null;
      replacementServes: boolean;
      raisedAt: string;
      closedAt: string | null;
    }>(sql`
      select sr.id, sr.status, sr.note, sr.assignment_id as "assignmentId",
        exists (select 1 from ${assignment} a where a.id = sr.assignment_id) as "assignmentExists",
        raiser.email as requester, looker.email as looker, closer.email as closer,
        ru.email as replacement,
        exists (select 1 from ${assignment} a where a.id = sr.replacement_assignment_id
          and a.shift_id = sr.shift_id and a.volunteer_id = sr.replacement_volunteer_id
          and a.role_id = sr.role_id) as "replacementServes",
        sr.raised_at::text as "raisedAt", sr.closed_at::text as "closedAt"
      from ${swapRequest} sr
      join ${shift} s on s.id = sr.shift_id
      join ${ministryParticipation} p on p.id = s.participation_id
      join ${ministry} m on m.id = p.ministry_id
      join ${event} e on e.id = p.event_id
      join ${cycle} c on c.id = e.cycle_id
      join ${user} raiser on raiser.id = sr.raised_by
      left join ${user} looker on looker.id = sr.looking_by
      left join ${user} closer on closer.id = sr.closed_by
      left join ${volunteer} rv on rv.id = sr.replacement_volunteer_id
      left join ${user} ru on ru.id = rv.user_id
      where m.name = 'Kids' and c.start_date = '2026-04-01'
      order by sr.raised_at, sr.id`);
    return rows.rows;
  }

  it('holds three open Swap requests on the Kids board with real reasons: one marked by the other Kids leader, one after a kept request', async () => {
    const requests = await kidsSwapRequests();
    expect(
      await queryCount({
        query: sql`select count(*) as value from ${swapRequest}`,
      }),
    ).toBe(requests.length);
    const open = requests.filter((request) => request.status === 'open');
    expect(open).toHaveLength(3);
    for (const request of requests) {
      expect(request.note.trim().length).toBeGreaterThanOrEqual(
        appConfig.swapRequest.noteMinLength,
      );
    }
    for (const request of open) {
      expect(request.assignmentExists).toBe(true);
    }
    expect(open.map((request) => request.looker)).toEqual(
      expect.arrayContaining(['otavio.guimaraes@igreja-semente.test', null]),
    );
    expect(open.filter((request) => request.looker !== null)).toHaveLength(1);

    const kept = requests.filter((request) => request.status === 'kept');
    expect(kept).toHaveLength(1);
    const [earlier] = kept;
    const again = open.find(
      (request) => request.assignmentId === earlier?.assignmentId,
    );
    expect(again).toMatchObject({
      looker: null,
      requester: earlier?.requester,
    });
    expect(earlier?.closer).toBe('natalia.viana@igreja-semente.test');
    expect(Date.parse(String(earlier?.closedAt))).toBeLessThan(
      Date.parse(String(again?.raisedAt)),
    );
    // Three different people asked, so the three open ones are three spots.
    expect(new Set(open.map((request) => request.assignmentId)).size).toBe(3);
  });

  it('covers one request with a replacement, for the read-only outcome', async () => {
    const covered = (await kidsSwapRequests()).filter(
      (request) => request.status === 'covered',
    );
    expect(covered).toHaveLength(1);
    expect(covered[0]).toMatchObject({
      assignmentExists: false,
      closer: 'natalia.viana@igreja-semente.test',
      replacementServes: true,
    });
    expect(covered[0]?.replacement).not.toBe(covered[0]?.requester);
  });

  it('alerts both Kids leaders of each request, pointing at real requests, and tells the kept and covered people', async () => {
    const requests = await kidsSwapRequests();
    const alerts = await testDb.execute<{
      email: string;
      requestId: string;
      known: boolean;
      read: boolean;
    }>(sql`
      select u.email, n.data->>'swapRequestId' as "requestId",
        exists (select 1 from ${swapRequest} sr
          join ${shift} s on s.id = sr.shift_id
          join ${ministryParticipation} p on p.id = s.participation_id
          join ${event} e on e.id = p.event_id
          where sr.id::text = n.data->>'swapRequestId'
            and p.ministry_id::text = n.data->>'ministryId'
            and e.cycle_id::text = n.data->>'cycleId'
            and sr.note = n.data->>'note') as known,
        n.read_at is not null as read
      from notification n join ${user} u on u.id = n.user_id
      where n.kind = 'swap_request'
      order by u.email, n.created_at`);
    const leaders = [
      'natalia.viana@igreja-semente.test',
      'otavio.guimaraes@igreja-semente.test',
    ];
    expect(alerts.rows).toEqual(
      leaders.flatMap((email) =>
        requests.map((request) => ({
          email,
          requestId: request.id,
          known: true,
          read: request.status !== 'open',
        })),
      ),
    );

    const told = await testDb.execute<{ email: string; kind: string }>(sql`
      select u.email, n.kind from notification n join ${user} u on u.id = n.user_id
      where n.kind in ('swap_request_answered', 'swap_request_covered', 'swap_request_placed')
      order by n.kind, u.email`);
    const keptRequest = requests.find((request) => request.status === 'kept');
    const coveredRequest = requests.find(
      (request) => request.status === 'covered',
    );
    // The inbox persona holds one of each too, over her own Shifts (#1483).
    const inboxPersona = 'natalia.viana@igreja-semente.test';
    const byEmail = (
      left: { email?: string | null },
      right: { email?: string | null },
    ): number => String(left.email).localeCompare(String(right.email));
    expect(told.rows).toEqual([
      ...[
        { email: keptRequest?.requester, kind: 'swap_request_answered' },
        { email: inboxPersona, kind: 'swap_request_answered' },
      ].sort(byEmail),
      ...[
        { email: coveredRequest?.requester, kind: 'swap_request_covered' },
        { email: inboxPersona, kind: 'swap_request_covered' },
      ].sort(byEmail),
      ...[
        { email: coveredRequest?.replacement, kind: 'swap_request_placed' },
        { email: inboxPersona, kind: 'swap_request_placed' },
      ].sort(byEmail),
    ]);
  });

  it("gives every live availability check of a Cycle not yet ended a needed Role, Kids' swap board its seats only", async () => {
    // Nothing in this graph is still asking: the swap board is published.
    const checks = await testDb.execute<{
      email: string;
      live: boolean;
      needed: boolean;
    }>(sql`
      select u.email, ch.withdrawn_at is null as live,
        exists (select 1 from ${ministryMembershipRole} r
          join ${shiftRequirement} sr on sr.role_id = r.role_id
          join ${ministryParticipation} p on p.id = sr.participation_id
          join ${event} e on e.id = p.event_id
          where r.ministry_membership_id = mv.id and p.ministry_id = mv.ministry_id
            and e.cycle_id = ch.cycle_id and mv.status = 'active') as needed
      from ${availabilityCheck} ch
      join ${cycle} c on c.id = ch.cycle_id
      join ${ministryMembership} mv on mv.id = ch.ministry_membership_id
      join ${volunteer} v on v.id = mv.volunteer_id
      join ${user} u on u.id = v.user_id
      where c.end_date >= ${ANCHOR}
      order by u.email`);
    expect(checks.rows).toHaveLength(SWAP_BOARD_KIDS_SEATS);
    expect(checks.rows.filter((row) => !row.live || !row.needed)).toEqual([]);
    expect(
      await queryCount({
        query: sql`select count(*) as value from availability_ask`,
      }),
    ).toBe(0);
  });

  it('passes its own verification', async () => {
    await expect(
      verifyDevelopmentGraph({ db: testDb, seeded }),
    ).resolves.toBeUndefined();
  });

  it.each([
    {
      label: 'a Kids Ministry leader is demoted',
      problem: 'Kids',
      break: async ({ tx }: SeedTransactionInput) => {
        await tx.execute(sql`delete from ${accessGrant}
          where id = (select g.id from ${accessGrant} g join ${ministry} m on m.id = g.ministry_id
            where m.name = 'Kids' and g.role = 'ministry-leader' order by g.id limit 1)`);
      },
    },
    {
      label: 'a Volunteer loses their credential account',
      problem: 'credential',
      break: async ({ tx }: SeedTransactionInput) => {
        await tx.execute(sql`delete from ${account}
          where user_id = (select user_id from ${volunteer} order by id limit 1)`);
      },
    },
    {
      label: 'a Ministry Membership is missing',
      problem: 'Intercessão',
      break: async ({ tx }: SeedTransactionInput) => {
        await tx.execute(sql`delete from ${ministryMembership}
          where id = (select mv.id from ${ministryMembership} mv join ${ministry} m on m.id = mv.ministry_id
            where m.name = 'Intercessão' and not ${leadsInRaw} order by mv.id limit 1)`);
      },
    },
    {
      label: 'a Ministry Membership leaks into the other Church',
      problem: 'Church',
      break: async ({ tx }: SeedTransactionInput) => {
        await tx.execute(sql`update ${ministryMembership} set church_id = ${seeded.secondChurch.id}
          where id = (select id from ${ministryMembership} where church_id = ${seeded.church.id} order by id limit 1)`);
      },
    },
    {
      label: 'a Volunteer loses a Role qualification',
      problem: 'Role qualifications',
      break: async ({ tx }: SeedTransactionInput) => {
        await tx.execute(sql`delete from ${ministryMembershipRole}
          where id = (select id from ${ministryMembershipRole} order by id limit 1)`);
      },
    },
    {
      label: 'a Sector leaks into the other Church',
      problem: 'Church',
      break: async ({ tx }: SeedTransactionInput) => {
        await tx.execute(sql`update ${sector} set church_id = ${seeded.secondChurch.id}
          where id = (select id from ${sector} where church_id = ${seeded.church.id} order by id limit 1)`);
      },
    },
    {
      label: 'an EventTemplate loses a TemplateTimeBlock',
      problem: 'EventTemplate',
      break: async ({ tx }: SeedTransactionInput) => {
        await tx.execute(
          sql`delete from ${templateTimeBlock} where start_time = '18:30'`,
        );
      },
    },
    {
      label: 'Kids serves Sunday at 08:00',
      problem: 'UsualSetup',
      break: async ({ tx }: SeedTransactionInput) => {
        await tx.execute(
          sql`update ${usuallyServes} set serves = true where serves = false`,
        );
      },
    },
    {
      label: 'the historical Cycle is not open',
      problem: 'Cycle',
      break: async ({ tx }: SeedTransactionInput) => {
        await tx.execute(sql`update ${cycle} set state = 'draft'`);
      },
    },
    {
      label: "a Cycle covers the anchor's month",
      problem: 'Cycle',
      break: async ({ tx }: SeedTransactionInput) => {
        await tx.execute(sql`insert into ${cycle} (church_id, name, start_date, end_date)
          values (${seeded.church.id}, 'Março 2026', '2026-03-01', '2026-03-31')`);
      },
    },
    {
      label: 'an Event is not past',
      problem: 'Event',
      break: async ({ tx }: SeedTransactionInput) => {
        await tx.execute(sql`update ${event} set status = 'scheduled'
          where id = (select id from ${event}
            where cycle_id = ${seeded.historicalCycle.id} order by id limit 1)`);
      },
    },
    {
      label: 'a MinistryParticipation is left unpublished',
      problem: 'MinistryParticipation',
      break: async ({ tx }: SeedTransactionInput) => {
        await tx.execute(sql`update ${ministryParticipation} set state = 'assigning'
          where id = (select p.id from ${ministryParticipation} p join ${event} e on e.id = p.event_id
            where e.cycle_id = ${seeded.historicalCycle.id} order by p.id limit 1)`);
      },
    },
    {
      label: 'Projeção loses a requirement on its Kids Sector',
      problem: 'ShiftRequirement',
      break: async ({ tx }: SeedTransactionInput) => {
        await tx.execute(sql`delete from ${shiftRequirement}
          where id = (select sr.id from ${shiftRequirement} sr
            join ${sector} sc on sc.id = sr.sector_id
            join ${ministry} m on m.id = sc.ministry_id
            where m.name = 'Projeção' and sc.name = 'Kids' order by sr.id limit 1)`);
      },
    },
    {
      label: 'an Assignment is removed',
      problem: 'staffed',
      break: async ({ tx }: SeedTransactionInput) => {
        await tx.execute(sql`delete from ${assignment}
          where id = (select a.id from ${assignment} a where a.status = 'pending'
            and a.assigned_at = '2026-01-27T13:00:00Z' order by a.id limit 1)`);
      },
    },
    {
      label: 'a Volunteer is double-booked',
      problem: 'overlap',
      break: async ({ tx }: SeedTransactionInput) => {
        await tx.execute(sql`update ${assignment} target set volunteer_id = other.volunteer_id
          from ${assignment} other, ${shift} target_shift, ${shift} other_shift
          where target.id = (select a.id from ${assignment} a join ${shift} s on s.id = a.shift_id
              join ${shift} o on o.event_time_block_id = s.event_time_block_id and o.id <> s.id
              join ${assignment} b on b.shift_id = o.id and b.status = 'pending'
              where a.status = 'pending' order by a.id limit 1)
            and target_shift.id = target.shift_id
            and other_shift.event_time_block_id = target_shift.event_time_block_id
            and other_shift.id <> target_shift.id
            and other.shift_id = other_shift.id and other.status = 'pending'
            and other.id = (select b.id from ${assignment} b where b.shift_id = other_shift.id
              and b.status = 'pending' order by b.id limit 1)`);
      },
    },
    {
      label: 'a Volunteer serves a Shift they marked unavailable',
      problem: 'unavailable',
      break: async ({ tx }: SeedTransactionInput) => {
        await tx.execute(sql`insert into unavailable_shift (church_id, availability_check_id, shift_id)
          select c.church_id, c.id, a.shift_id
          from ${assignment} a
          join ${ministryMembership} mv on mv.volunteer_id = a.volunteer_id
          join ${availabilityCheck} c on c.ministry_membership_id = mv.id
          where a.status = 'pending'
          order by a.id, c.id
          limit 1`);
      },
    },
    {
      label: 'an Assignment loses its created audit',
      problem: 'audit',
      break: async ({ tx }: SeedTransactionInput) => {
        await tx.execute(sql`delete from assignment_audit
          where id = (select id from assignment_audit where action = 'created' order by id limit 1)`);
      },
    },
    {
      label: 'an assigned Volunteer misses the publish notification',
      problem: 'notification',
      break: async ({ tx }: SeedTransactionInput) => {
        await tx.execute(sql`delete from notification
          where id = (select id from notification where kind = 'schedule_published'
            and data->>'cycleId' = ${seeded.historicalCycle.id} order by id limit 1)`);
      },
    },
    {
      label: 'the marked Swap request loses its "looking into it" mark',
      problem: 'looking into it',
      break: async ({ tx }: SeedTransactionInput) => {
        await tx.execute(
          sql`update ${swapRequest} set looking_by = null, looking_since = null`,
        );
      },
    },
    {
      label: 'the covered Swap request loses its replacement',
      problem: 'replacement serves the spot',
      break: async ({ tx }: SeedTransactionInput) => {
        await tx.execute(sql`update ${swapRequest} set replacement_volunteer_id = null
          where status = 'covered'`);
      },
    },
    {
      label: 'a Swap request alert points at no request',
      problem: 'swap_request alerts naming',
      break: async ({ tx }: SeedTransactionInput) => {
        await tx.execute(sql`update notification
          set data = jsonb_set(data, '{swapRequestId}', to_jsonb(gen_random_uuid()::text))
          where id = (select id from notification where kind = 'swap_request' order by id limit 1)`);
      },
    },
    {
      label: 'the removal notice loses its message',
      problem: 'ministry_removed',
      break: async ({ tx }: SeedTransactionInput) => {
        await tx.execute(sql`update notification set data = data - 'message'
          where kind = 'ministry_removed'`);
      },
    },
    {
      label: 'an existing member holds a Ministry Invitation',
      problem: 'existing-member',
      break: async ({ tx }: SeedTransactionInput) => {
        await tx.execute(sql`update ${ministryInvitation} set church_invitation_id = null,
            invitee_user_id = (select id from ${user}
              where email = 'rafael.moura@igreja-semente.test')
          where id = (select id from ${ministryInvitation} order by id limit 1)`);
      },
    },
    {
      label:
        'a cross-Ministry Volunteer confirmed availability with an unmarked overlap',
      problem: 'confirm',
      break: async ({ tx }: SeedTransactionInput) => {
        await tx.execute(sql`delete from unavailable_shift
          where id = (select u.id from unavailable_shift u
            join ${availabilityCheck} c on c.id = u.availability_check_id
            join ${ministryMembership} mv on mv.id = c.ministry_membership_id
            join ${volunteer} v on v.id = mv.volunteer_id
            join ${user} usr on usr.id = v.user_id
            where usr.email = 'bruno.dias@igreja-semente.test' order by u.id limit 1)`);
      },
    },
    {
      label:
        'an eligible member of an asking Schedule has no live availability check',
      problem: 'without a live availability check',
      break: async ({ tx }: SeedTransactionInput) => {
        // Kids' swap board, back to assigning and asked, with one check withdrawn.
        await tx.execute(sql`update ${ministryParticipation} p set state = 'assigning'
          from ${event} e, ${ministry} m
          where e.id = p.event_id and m.id = p.ministry_id and m.name = 'Kids'
            and e.cycle_id = ${seeded.swapBoardCycle.id}`);
        await tx.execute(sql`insert into availability_ask (church_id, ministry_id, cycle_id, asked_at)
          select church_id, id, ${seeded.swapBoardCycle.id}, now() from ${ministry}
          where name = 'Kids' and church_id = ${seeded.church.id}`);
        await tx.execute(sql`update ${availabilityCheck} set withdrawn_at = now()
          where id = (select id from ${availabilityCheck}
            where cycle_id = ${seeded.swapBoardCycle.id} order by id limit 1)`);
      },
    },
    {
      label:
        'a live availability check sits on a membership with no needed Role',
      problem: 'without a needed Role for their Schedule',
      break: async ({ tx }: SeedTransactionInput) => {
        await tx.execute(sql`delete from ${ministryMembershipRole}
          where ministry_membership_id = (select ministry_membership_id from ${availabilityCheck}
            where cycle_id = ${seeded.swapBoardCycle.id} order by id limit 1)`);
      },
    },
  ])('refuses the graph when $label', async ({
    problem,
    break: breakGraph,
  }) => {
    await withRolledBack({
      run: async ({ tx }) => {
        await breakGraph({ tx });
        await expect(
          verifyDevelopmentGraph({ db: tx, seeded }),
        ).rejects.toThrow(problem);
      },
    });
  });
});

import { appConfig } from '@church/app-config';
import {
  account,
  assignment,
  church,
  event,
  member,
  ministry,
  ministryInvitation,
  ministryMembership,
  ministryMembershipRole,
  ministryMembershipTeam,
  ministryParticipation,
  notification,
  organization,
  role,
  sector,
  shift,
  swapRequest,
  team,
  user,
  volunteer,
} from '@church/db';
import { and, count, eq, isNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { SEED_PLATFORM_OPERATOR_ID } from '../blueprints/credentials';
import { DEVELOPMENT_BLUEPRINT } from '../blueprints/development';
import type {
  ChurchDirectoryBlueprint,
  MinistryBlueprint,
} from '../blueprints/directory/types';
import type { SeededChurchSummary, SeedWriter } from '../recipe';
import {
  type DevelopmentRecipeResult,
  memberInboxDirectAdds,
} from '../recipes/development';
import { availabilityCheckProblems } from './verify-availability';
import { historyProblems } from './verify-history';
import {
  isChurchOwner,
  leadsMinistry,
} from '@/modules/core/infrastructure/repositories/access-conditions';

// The names the raw checks give the two tables, for a condition inside them.
const mv = alias(ministryMembership, 'mv');
const v = alias(volunteer, 'v');
const leadsInRaw = leadsMinistry({
  userId: v.userId,
  churchId: mv.churchId,
  ministryId: mv.ministryId,
});

export interface VerifyDevelopmentGraphInput {
  db: SeedWriter;
  seeded: DevelopmentRecipeResult;
}

interface ChurchCheckInput {
  db: SeedWriter;
  seededChurch: SeededChurchSummary;
  blueprint: ChurchDirectoryBlueprint;
}

interface MinistryExpectation {
  memberships: number;
  leaders: number;
  /** Role qualification rows: each seat's Roles, once per person in it. */
  qualifications: number;
}

interface ExpectMinistryInput {
  blueprint: ChurchDirectoryBlueprint;
  ministryBlueprint: MinistryBlueprint;
}

/** What the blueprint says one Ministry must hold once loaded. */
function expectMinistry({
  blueprint,
  ministryBlueprint,
}: ExpectMinistryInput): MinistryExpectation {
  const expectation: MinistryExpectation = {
    memberships: 0,
    leaders: 0,
    qualifications: 0,
  };
  const seats = [
    ...ministryBlueprint.schedule.map((group) => ({
      seat: group.seat,
      size: group.people.length,
    })),
    ...blueprint.crossMinistry
      .filter((group) => group.ministry.name === ministryBlueprint.name)
      .map((group) => ({ seat: group.seat, size: group.emails.length })),
  ];
  for (const { seat, size } of seats) {
    expectation.memberships += size;
    if (seat.ministryLeader) expectation.leaders += size;
    expectation.qualifications += seat.roles.length * size;
  }
  if (blueprint === DEVELOPMENT_BLUEPRINT.primary) {
    // The primary ChurchAdmin was added directly, behind their inbox.
    for (const directAdd of memberInboxDirectAdds({ blueprint })) {
      if (directAdd.ministry.name !== ministryBlueprint.name) continue;
      expectation.memberships += 1;
      expectation.qualifications += directAdd.roleNames.length;
    }
    const { roleLessLeader } = DEVELOPMENT_BLUEPRINT.ministryStates;
    if (roleLessLeader.ministry.name === ministryBlueprint.name) {
      expectation.memberships += 1;
      expectation.leaders += 1;
    }
  }
  return expectation;
}

interface SortedNamesInput {
  db: SeedWriter;
  ministryId: string;
  table: typeof role | typeof sector;
}

async function sortedNames({
  db,
  ministryId,
  table,
}: SortedNamesInput): Promise<string> {
  const rows = await db
    .select({ name: table.name })
    .from(table)
    .where(eq(table.ministryId, ministryId));
  return rows
    .map((row) => row.name)
    .sort()
    .join(', ');
}

interface MinistryCheckInput {
  db: SeedWriter;
  blueprint: ChurchDirectoryBlueprint;
  ministryBlueprint: MinistryBlueprint;
  ministryId: string;
  /** How problems name this Ministry, e.g. `Kids in igreja-semente`. */
  label: string;
}

/** One Ministry's Memberships, leaders, Role qualifications, Roles and Sectors. */
async function ministryProblems({
  db,
  blueprint,
  ministryBlueprint,
  ministryId,
  label,
}: MinistryCheckInput): Promise<string[]> {
  const problems: string[] = [];
  const expected = expectMinistry({ blueprint, ministryBlueprint });

  const [memberships] = await db
    .select({
      total: count(),
      leaders: sql<number>`count(*) filter (where ${leadsMinistry({
        userId: volunteer.userId,
        churchId: ministryMembership.churchId,
        ministryId: ministryMembership.ministryId,
      })})::int`,
    })
    .from(ministryMembership)
    .innerJoin(volunteer, eq(volunteer.id, ministryMembership.volunteerId))
    .where(
      and(
        eq(ministryMembership.ministryId, ministryId),
        eq(ministryMembership.status, 'active'),
        isNull(ministryMembership.leftAt),
      ),
    );
  if (memberships?.total !== expected.memberships) {
    problems.push(
      `${label} has ${memberships?.total ?? 0} Ministry Memberships, expected ${expected.memberships}`,
    );
  }
  if (memberships?.leaders !== expected.leaders) {
    problems.push(
      `${label} has ${memberships?.leaders ?? 0} Ministry leaders, expected ${expected.leaders}`,
    );
  }

  const [qualifications] = await db
    .select({ value: count() })
    .from(ministryMembershipRole)
    .innerJoin(
      ministryMembership,
      eq(ministryMembership.id, ministryMembershipRole.ministryMembershipId),
    )
    .innerJoin(role, eq(role.id, ministryMembershipRole.roleId))
    .where(
      and(
        eq(ministryMembership.ministryId, ministryId),
        eq(ministryMembership.status, 'active'),
        isNull(ministryMembership.leftAt),
        eq(role.ministryId, ministryId),
      ),
    );
  if (qualifications?.value !== expected.qualifications) {
    problems.push(
      `${label} has ${qualifications?.value ?? 0} Role qualifications, expected ${expected.qualifications}`,
    );
  }

  const roles = await sortedNames({ db, ministryId, table: role });
  if (roles !== [...ministryBlueprint.roles].sort().join(', ')) {
    problems.push(`${label} has Roles [${roles}]`);
  }
  const sectors = await sortedNames({ db, ministryId, table: sector });
  if (sectors !== [...ministryBlueprint.sectors].sort().join(', ')) {
    problems.push(`${label} has Sectors [${sectors}]`);
  }

  return problems;
}

/** The Church, its Owner, and each of its Ministries. */
async function churchProblems({
  db,
  seededChurch,
  blueprint,
}: ChurchCheckInput): Promise<string[]> {
  const problems: string[] = [];
  const label = seededChurch.slug;

  const [churchRow] = await db
    .select({ timezone: church.timezone })
    .from(organization)
    .innerJoin(church, eq(church.id, organization.id))
    .where(eq(organization.id, seededChurch.id));
  if (churchRow?.timezone !== blueprint.church.timezone) {
    problems.push(
      `Church ${label} is missing or not in ${blueprint.church.timezone}`,
    );
  }

  const [admin] = await db
    .select({ value: count() })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(
      and(
        eq(member.organizationId, seededChurch.id),
        isChurchOwner({
          userId: member.userId,
          churchId: member.organizationId,
        }),
        eq(user.email, blueprint.churchAdmin.email),
      ),
    );
  if (admin?.value !== 1) {
    problems.push(`${blueprint.churchAdmin.email} is not ${label}'s Owner`);
  }

  const ministries = await db
    .select({ id: ministry.id, name: ministry.name })
    .from(ministry)
    .where(eq(ministry.churchId, seededChurch.id));
  const ministryIdByName = new Map(ministries.map((row) => [row.name, row.id]));

  const declaredMinistries =
    blueprint === DEVELOPMENT_BLUEPRINT.primary
      ? [
          ...blueprint.ministries,
          DEVELOPMENT_BLUEPRINT.ministryStates.emptyMinistry,
        ]
      : blueprint.ministries;
  for (const ministryBlueprint of declaredMinistries) {
    const ministryLabel = `${ministryBlueprint.name} in ${label}`;
    const ministryId = ministryIdByName.get(ministryBlueprint.name);
    if (!ministryId) {
      problems.push(`${ministryLabel} is missing`);
      continue;
    }
    problems.push(
      ...(await ministryProblems({
        db,
        blueprint,
        ministryBlueprint,
        ministryId,
        label: ministryLabel,
      })),
    );
  }

  return problems;
}

/** A `type`, not an interface: `execute` rows must be index-signature records. */
type CountRow = {
  value: string;
};

interface DbInput {
  db: SeedWriter;
}

interface CountOfInput extends DbInput {
  query: ReturnType<typeof sql>;
}

async function countOf({ db, query }: CountOfInput): Promise<number> {
  const result = await db.execute<CountRow>(query);
  return Number(result.rows[0]?.value ?? 0);
}

/** How many distinct people the blueprint declares, across both Churches. */
function expectedPeople(): number {
  const emails = new Set<string>();
  for (const blueprint of DEVELOPMENT_BLUEPRINT.churches) {
    emails.add(blueprint.churchAdmin.email);
    for (const ministryBlueprint of blueprint.ministries) {
      for (const group of ministryBlueprint.schedule) {
        for (const person of group.people) emails.add(person.email);
      }
    }
  }
  emails.add(DEVELOPMENT_BLUEPRINT.ministryStates.roleLessLeader.person.email);
  emails.add(DEVELOPMENT_BLUEPRINT.secondPrimaryAdmin.email);
  emails.add(DEVELOPMENT_BLUEPRINT.withoutChurch.email);
  return emails.size;
}

function expectedCrossMinistryVolunteers(): number {
  const emails = new Set(
    DEVELOPMENT_BLUEPRINT.churches.flatMap((blueprint) =>
      blueprint.crossMinistry.flatMap((group) => group.emails),
    ),
  );
  const primary = DEVELOPMENT_BLUEPRINT.primary;
  if (memberInboxDirectAdds({ blueprint: primary }).length > 1) {
    emails.add(primary.churchAdmin.email);
  }
  return emails.size;
}

function expectedMultiChurchUsers(): number {
  return new Set(
    DEVELOPMENT_BLUEPRINT.multiChurchMemberships.flatMap(
      (group) => group.emails,
    ),
  ).size;
}

/** Sign-in structure, qualifications, cross-Ministry service, tenant isolation and active-Volunteer uniqueness. */
async function graphWideProblems({ db }: DbInput): Promise<string[]> {
  const problems: string[] = [];

  const people = await countOf({
    db,
    query: sql`select count(*) as value from ${user} where ${user.id} <> ${SEED_PLATFORM_OPERATOR_ID}`,
  });
  if (people !== expectedPeople()) {
    problems.push(`${people} seeded Users, expected ${expectedPeople()}`);
  }

  const unauthenticatable = await countOf({
    db,
    query: sql`select count(*) as value from ${user} u
      where u.id <> ${SEED_PLATFORM_OPERATOR_ID}
        and (not u.email_verified
          or (select count(*) from ${account} a
              where a.user_id = u.id and a.provider_id = 'credential'
                and a.password is not null) <> 1)`,
  });
  if (unauthenticatable > 0) {
    problems.push(
      `${unauthenticatable} Users lack a verified email and one credential account`,
    );
  }

  const teamRows = await countOf({
    db,
    query: sql`select (select count(*) from ${team}) + (select count(*) from ${ministryMembershipTeam}) as value`,
  });
  if (teamRows > 0) {
    problems.push(`${teamRows} Team or Team Membership rows, expected none`);
  }

  const crossMinistry = await countOf({
    db,
    query: sql`select count(*) as value from (
        select ${ministryMembership.volunteerId} from ${ministryMembership}
        where ${ministryMembership.status} = 'active' and ${ministryMembership.leftAt} is null
        group by ${ministryMembership.volunteerId} having count(*) > 1
      ) as cross_ministry`,
  });
  if (crossMinistry !== expectedCrossMinistryVolunteers()) {
    problems.push(
      `${crossMinistry} cross-Ministry Volunteers, expected ${expectedCrossMinistryVolunteers()}`,
    );
  }

  const outsideChurch = await countOf({
    db,
    query: sql`select (
        (select count(*) from ${ministryMembership} mv
          join ${volunteer} v on v.id = mv.volunteer_id
          join ${ministry} m on m.id = mv.ministry_id
          where mv.church_id <> v.church_id or mv.church_id <> m.church_id)
      + (select count(*) from ${role} r join ${ministry} m on m.id = r.ministry_id
          where r.church_id <> m.church_id)
      + (select count(*) from ${sector} sc join ${ministry} m on m.id = sc.ministry_id
          where sc.church_id <> m.church_id)
      + (select count(*) from ${ministryMembershipRole} q
          join ${ministryMembership} mv on mv.id = q.ministry_membership_id
          join ${role} r on r.id = q.role_id
          where q.church_id <> mv.church_id or r.church_id <> mv.church_id)
      + (select count(*) from ${volunteer} v
          where not exists (select 1 from ${member} cm
            where cm.organization_id = v.church_id and cm.user_id = v.user_id))
      ) as value`,
  });
  if (outsideChurch > 0) {
    problems.push(`${outsideChurch} rows reach outside their own Church`);
  }

  const misqualified = await countOf({
    db,
    query: sql`select (
        (select count(*) from ${ministryMembership} mv
          join ${volunteer} v on v.id = mv.volunteer_id
          where not ${leadsInRaw}
            and not exists (select 1 from ${ministryMembershipRole} q
              where q.ministry_membership_id = mv.id))
      + (select count(*) from ${ministryMembershipRole} q
          join ${ministryMembership} mv on mv.id = q.ministry_membership_id
          join ${role} r on r.id = q.role_id
          where r.ministry_id <> mv.ministry_id)
      ) as value`,
  });
  if (misqualified > 0) {
    problems.push(
      `${misqualified} volunteer Ministry Memberships lack Role qualifications or hold another Ministry's Role`,
    );
  }

  const doubleVolunteers = await countOf({
    db,
    query: sql`select count(*) as value from (
        select ${volunteer.userId} from ${volunteer}
        where ${volunteer.leftAt} is null and ${volunteer.status} = 'active'
        group by ${volunteer.userId} having count(*) > 1
      ) as double_volunteers`,
  });
  if (doubleVolunteers > 0) {
    problems.push(
      `${doubleVolunteers} Users are an active Volunteer more than once`,
    );
  }

  const multiChurch = await countOf({
    db,
    query: sql`select count(*) as value from (
        select ${member.userId} from ${member}
        group by ${member.userId} having count(distinct ${member.organizationId}) > 1
      ) as multi_church`,
  });
  if (multiChurch !== expectedMultiChurchUsers()) {
    problems.push(
      `${multiChurch} multi-Church Users, expected ${expectedMultiChurchUsers()}`,
    );
  }

  return problems;
}

/**
 * The member inbox's membership notices: the ChurchAdmin's direct adds, two
 * removals with a message and one level change, each over a membership of the
 * recipient's own; and no existing-member Ministry Invitation left behind.
 */
async function membershipNoticeProblems({ db }: DbInput): Promise<string[]> {
  const checks = {
    "ministry_added notices over the recipient's active membership": {
      actual: await countOf({
        db,
        query: sql`select count(*) as value from ${notification} n
          join ${ministryMembership} mv on mv.id::text = n.data->>'membershipId'
          join ${volunteer} v on v.id = mv.volunteer_id and v.user_id = n.user_id
          where n.kind = 'ministry_added' and mv.status = 'active'`,
      }),
      expected: memberInboxDirectAdds({
        blueprint: DEVELOPMENT_BLUEPRINT.primary,
      }).length,
    },
    'ministry_removed notices with a message over an ended membership': {
      actual: await countOf({
        db,
        query: sql`select count(*) as value from ${notification} n
          join ${ministryMembership} mv on mv.id::text = n.data->>'membershipId'
          join ${volunteer} v on v.id = mv.volunteer_id and v.user_id = n.user_id
          where n.kind = 'ministry_removed' and mv.status = 'inactive'
            and mv.left_at is not null and n.data->>'message' <> ''`,
      }),
      // Rafael's from Estacionamento, and the inbox persona's (#1483).
      expected: 2,
    },
    "ministry_leader_level_changed notices at the membership's level": {
      actual: await countOf({
        db,
        query: sql`select count(*) as value from ${notification} n
          join ${ministryMembership} mv on mv.id::text = n.data->>'membershipId'
          join ${volunteer} v on v.id = mv.volunteer_id and v.user_id = n.user_id
          where n.kind = 'ministry_leader_level_changed' and mv.status = 'active'
            and (case when ${leadsInRaw} then 'leader' else 'volunteer' end)
              = n.data->>'ministryAccessLevel'`,
      }),
      expected: 1,
    },
    'existing-member Ministry Invitations': {
      actual: await countOf({
        db,
        query: sql`select count(*) as value from ${ministryInvitation}
          where ${ministryInvitation.churchInvitationId} is null`,
      }),
      expected: 0,
    },
  };
  const problems: string[] = [];
  for (const [label, { actual, expected }] of Object.entries(checks)) {
    if (actual !== expected) {
      problems.push(`${actual} ${label}, expected ${expected}`);
    }
  }
  return problems;
}

interface SwapBoardProblemsInput extends DbInput {
  swapBoardCycleId: string;
}

/**
 * The Kids Swap request board (#1420): three open requests with real reasons,
 * one marked "looking into it", one raised again after a kept one, one
 * covered whose replacement serves the spot, and both Kids leaders alerted
 * of each request with an alert naming it.
 */
async function swapBoardProblems({
  db,
  swapBoardCycleId,
}: SwapBoardProblemsInput): Promise<string[]> {
  const onBoard = sql`(select sr.* from ${swapRequest} sr
    join ${shift} s on s.id = sr.shift_id
    join ${ministryParticipation} p on p.id = s.participation_id
    join ${ministry} m on m.id = p.ministry_id
    join ${event} e on e.id = p.event_id
    where m.name = 'Kids' and e.cycle_id = ${swapBoardCycleId})`;
  const minLength = appConfig.swapRequest.noteMinLength;
  const checks = {
    'open Kids Swap requests with a real reason on a live Assignment': {
      actual: await countOf({
        db,
        query: sql`select count(*) as value from ${onBoard} sr
          where sr.status = 'open' and char_length(trim(sr.note)) >= ${minLength}
            and exists (select 1 from ${assignment} a where a.id = sr.assignment_id)`,
      }),
      expected: 3,
    },
    'open Kids Swap requests marked "looking into it"': {
      actual: await countOf({
        db,
        query: sql`select count(*) as value from ${onBoard} sr
          where sr.status = 'open' and sr.looking_by is not null
            and sr.looking_since is not null`,
      }),
      expected: 1,
    },
    'kept Kids Swap requests raised again on the same Assignment': {
      actual: await countOf({
        db,
        query: sql`select count(*) as value from ${onBoard} kept
          join ${swapRequest} again on again.assignment_id = kept.assignment_id
          where kept.status = 'kept' and again.status = 'open'
            and again.raised_at > kept.closed_at`,
      }),
      expected: 1,
    },
    'covered Kids Swap requests whose replacement serves the spot': {
      actual: await countOf({
        db,
        query: sql`select count(*) as value from ${onBoard} sr
          where sr.status = 'covered'
            and not exists (select 1 from ${assignment} a where a.id = sr.assignment_id)
            and exists (select 1 from ${assignment} a where a.shift_id = sr.shift_id
              and a.volunteer_id = sr.replacement_volunteer_id and a.role_id = sr.role_id)`,
      }),
      expected: 1,
    },
    'swap_request alerts naming a request of their Ministry and Cycle': {
      actual: await countOf({
        db,
        query: sql`select count(*) as value from ${notification} n
          join ${onBoard} sr on sr.id::text = n.data->>'swapRequestId'
          join ${shift} s on s.id = sr.shift_id
          join ${ministryParticipation} p on p.id = s.participation_id
          join ${event} e on e.id = p.event_id
          where n.kind = 'swap_request' and p.ministry_id::text = n.data->>'ministryId'
            and e.cycle_id::text = n.data->>'cycleId'`,
      }),
      expected: await countOf({
        db,
        query: sql`select 2 * count(*) as value from ${onBoard} sr`,
      }),
    },
    'swap_request alerts': {
      actual: await countOf({
        db,
        query: sql`select count(*) as value from ${notification} where kind = 'swap_request'`,
      }),
      expected: await countOf({
        db,
        query: sql`select 2 * count(*) as value from ${swapRequest}`,
      }),
    },
  };
  const problems: string[] = [];
  for (const [label, { actual, expected }] of Object.entries(checks)) {
    if (actual !== expected) {
      problems.push(`${actual} ${label}, expected ${expected}`);
    }
  }
  return problems;
}

/**
 * Reads the committed graph back against the blueprint and refuses it when a
 * critical invariant is missing, so the command never reports success for a
 * graph a developer cannot rely on.
 */
export async function verifyDevelopmentGraph({
  db,
  seeded,
}: VerifyDevelopmentGraphInput): Promise<void> {
  const problems = [
    ...(await churchProblems({
      db,
      seededChurch: seeded.church,
      blueprint: DEVELOPMENT_BLUEPRINT.primary,
    })),
    ...(await churchProblems({
      db,
      seededChurch: seeded.secondChurch,
      blueprint: DEVELOPMENT_BLUEPRINT.second,
    })),
    ...(await graphWideProblems({ db })),
    ...(await membershipNoticeProblems({ db })),
    ...(await swapBoardProblems({
      db,
      swapBoardCycleId: seeded.swapBoardCycle.id,
    })),
    ...(await historyProblems({
      db,
      seeded,
      blueprint: DEVELOPMENT_BLUEPRINT,
    })),
    ...(await availabilityCheckProblems({ db, anchor: seeded.anchor })),
  ];

  if (problems.length > 0) {
    throw new Error(`Seeded graph is incomplete: ${problems.join('; ')}.`);
  }
}

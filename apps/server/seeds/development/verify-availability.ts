import {
  actuallyServes,
  availabilityAsk,
  availabilityCheck,
  cycle,
  event,
  ministry,
  ministryMembership,
  ministryMembershipRole,
  ministryParticipation,
  shift,
  shiftRequirement,
  user,
  volunteer,
} from '@church/db';
import type { CalendarDay } from '@lunalabs/time';
import { sql } from 'drizzle-orm';
import type { SeedWriter } from '../recipe';

export interface AvailabilityCheckProblemsInput {
  db: SeedWriter;
  /** The seed's today: a Cycle ending before it no longer asks or withdraws. */
  anchor: CalendarDay;
}

/** `type`, not an interface: `execute` rows must be index-signature records. */
type KeyRow = {
  key: string;
};

interface ReportInput {
  label: string;
  keys: readonly string[];
}

function report({ label, keys }: ReportInput): string[] {
  if (keys.length === 0) return [];
  return [`${keys.length} ${label} (e.g. ${keys.slice(0, 5).join('; ')})`];
}

/**
 * ADR-0020's check rule over every Schedule whose Cycle has not ended: each
 * active Ministry Membership holding a Role a live Shift of a still-asking
 * Schedule needs has a live check, and no live check sits on a membership
 * that is not active or holds none of its Schedule's needed Roles. The
 * needed Roles are one small distinct set, so each membership is a lookup.
 */
export async function availabilityCheckProblems({
  db,
  anchor,
}: AvailabilityCheckProblemsInput): Promise<string[]> {
  // (Ministry, Cycle, Role) for every live Shift of a Cycle not yet ended.
  const needed = sql`needed as materialized (
    select distinct p.ministry_id, e.cycle_id, sr.role_id
    from ${shiftRequirement} sr
    join ${ministryParticipation} p on p.id = sr.participation_id
    join ${event} e on e.id = p.event_id
    join ${cycle} c on c.id = e.cycle_id
    join ${shift} sh on sh.id = sr.shift_id
    join event_time_block b on b.id = sh.event_time_block_id
    where c.end_date >= ${anchor} and e.status <> 'cancelled' and b.status = 'active')`;
  const holdsNeededRole = sql`exists (select 1 from ${ministryMembershipRole} r
    join needed n on n.role_id = r.role_id
    where r.ministry_membership_id = mm.id
      and n.ministry_id = mm.ministry_id and n.cycle_id = c.id)`;
  // Published once every serving participation is; a Schedule serving nothing is not.
  const servingState = (state: ReturnType<typeof sql>) => sql`exists (select 1
    from ${ministryParticipation} p
    join ${event} e on e.id = p.event_id
    where p.ministry_id = a.ministry_id and e.cycle_id = a.cycle_id
      and e.status <> 'cancelled' and ${state}
      and exists (select 1 from ${actuallyServes} i
        join event_time_block b on b.id = i.event_time_block_id
        where i.ministry_id = p.ministry_id and b.event_id = p.event_id))`;

  const missing = await db.execute<KeyRow>(sql`
    with ${needed}
    select u.email || '|' || m.name || '|' || c.name as key
    from ${availabilityAsk} a
    join ${cycle} c on c.id = a.cycle_id
    join ${ministry} m on m.id = a.ministry_id
    join ${ministryMembership} mm on mm.ministry_id = a.ministry_id
      and mm.church_id = a.church_id and mm.status = 'active'
    join ${volunteer} v on v.id = mm.volunteer_id
    join ${user} u on u.id = v.user_id
    where c.state = 'open' and c.end_date >= ${anchor}
      and (${servingState(sql`p.state <> 'published'`)}
        or not ${servingState(sql`true`)})
      and ${holdsNeededRole}
      and not exists (select 1 from ${availabilityCheck} ch
        where ch.cycle_id = a.cycle_id and ch.ministry_membership_id = mm.id
          and ch.withdrawn_at is null)
    order by key`);

  const stray = await db.execute<KeyRow>(sql`
    with ${needed}
    select u.email || '|' || m.name || '|' || c.name as key
    from ${availabilityCheck} ch
    join ${cycle} c on c.id = ch.cycle_id
    join ${ministryMembership} mm on mm.id = ch.ministry_membership_id
    join ${ministry} m on m.id = mm.ministry_id
    join ${volunteer} v on v.id = mm.volunteer_id
    join ${user} u on u.id = v.user_id
    where ch.withdrawn_at is null and c.end_date >= ${anchor}
      and (mm.status <> 'active' or not ${holdsNeededRole})
    order by key`);

  return [
    ...report({
      label:
        'eligible members of an asking Schedule without a live availability check',
      keys: missing.rows.map((row) => row.key),
    }),
    ...report({
      label:
        'live availability checks without a needed Role for their Schedule',
      keys: stray.rows.map((row) => row.key),
    }),
  ];
}

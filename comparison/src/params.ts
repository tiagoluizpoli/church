import type { SQL } from 'bun';
import { leadsMinistry } from '@/app-calls';

/**
 * Routes with parameters render one fixed seeded entity per persona (#1561).
 * The `development` recipe derives its ids, so the same entity has the same id
 * on both sides; they are read once from the baseline's screens database with
 * its (fixed) schema. Each entity is the persona's own when it has one in its
 * Active Church, else that Church's first, else Igreja Semente's first, in a
 * stable order (name or date, then id).
 */
export type Entities = Record<string, string>;

/** `$invitationId` under a `ministry` segment is a Ministry invitation. */
function entityName(previous: string | undefined, param: string): string {
  return param === 'invitationId' && previous === 'ministry'
    ? 'ministryInvitationId'
    : param;
}

/** The route's URL for these entities; refuses a parameter none fills. */
export function fillRoute(route: string, entities: Entities): string {
  const segments = route.split('/');
  return segments
    .map((segment, index) => {
      if (!segment.startsWith('$')) return segment;
      const param = segment.slice(1);
      if (param === 'invitationKind') return 'church';
      const value = entities[entityName(segments[index - 1], param)];
      if (!value) {
        throw new Error(`no seeded entity fills ${segment} in ${route}`);
      }
      return value;
    })
    .join('/');
}

export interface ResolveEntitiesInput {
  sql: SQL;
  /** The persona's sign-in; null when signed out. */
  email: string | null;
  /** The persona's Active Church; null falls back to Igreja Semente. */
  church: string | null;
}

const FALLBACK_CHURCH = 'igreja-semente';

export async function resolveEntities({
  sql,
  email,
  church,
}: ResolveEntitiesInput): Promise<Entities> {
  const leads = await leadsMinistry({ query: (text) => sql.unsafe(text) });
  const rows: Record<string, string | null>[] = await sql`
    with church as (select id, slug from organization where slug = ${church ?? FALLBACK_CHURCH}),
    semente as (select id from organization where slug = ${FALLBACK_CHURCH}),
    persona as (select id from "user" where email = ${email}),
    own_ministry as (
      select mm.ministry_id from ministry_membership mm
      join volunteer v on v.id = mm.volunteer_id
      join ministry mi on mi.id = mm.ministry_id
      where v.user_id = (select id from persona)
        and mm.church_id = (select id from church) and mm.status = 'active'
      order by ${sql.unsafe(leads)} desc, mi.name, mi.id limit 1),
    chosen_ministry as (select coalesce(
      (select ministry_id from own_ministry),
      (select id from ministry where church_id = (select id from church) order by name, id limit 1),
      (select id from ministry where church_id = (select id from semente) order by name, id limit 1)) as id),
    chosen_cycle as (select coalesce(
      (select id from cycle where church_id = (select id from church) and coalesce(to_jsonb(cycle)->>'has_been_opened', to_jsonb(cycle)->>'has_been_sent')::boolean order by start_date, id limit 1),
      (select id from cycle where church_id = (select id from semente) and coalesce(to_jsonb(cycle)->>'has_been_opened', to_jsonb(cycle)->>'has_been_sent')::boolean order by start_date, id limit 1)) as id),
    first_event as (select id from event where cycle_id = (select id from chosen_cycle) order by start, id limit 1),
    ministry_block as (
      select etb.id from event_time_block etb
      join event e on e.id = etb.event_id
      join shift s on s.event_time_block_id = etb.id
      join ministry_participation mp on mp.id = s.participation_id
      where e.cycle_id = (select id from chosen_cycle) and mp.ministry_id = (select id from chosen_ministry)
      order by e.start, etb.start_time, etb.id limit 1),
    any_block as (
      select etb.id from event_time_block etb join event e on e.id = etb.event_id
      where e.cycle_id = (select id from chosen_cycle) order by e.start, etb.start_time, etb.id limit 1),
    cycle_assignment as (
      select a.id, v.user_id from assignment a
      join shift s on s.id = a.shift_id
      join event_time_block etb on etb.id = s.event_time_block_id
      join event e on e.id = etb.event_id
      join volunteer v on v.id = a.volunteer_id
      where e.cycle_id = (select id from chosen_cycle)
      order by v.user_id = (select id from persona) desc nulls last, s.start_time, a.id),
    persona_check as (
      select ac.id from availability_check ac
      join ministry_membership mm on mm.id = ac.ministry_membership_id
      join volunteer v on v.id = mm.volunteer_id
      join cycle c on c.id = ac.cycle_id
      where v.user_id = (select id from persona) and ac.church_id = (select id from church)
      order by c.start_date desc, ac.id limit 1),
    church_check as (
      select ac.id from availability_check ac join cycle c on c.id = ac.cycle_id
      where ac.church_id in (select id from church union all select id from semente)
      order by ac.church_id = (select id from church) desc, c.start_date desc, ac.id limit 1)
    select
      (select id from church) as "churchId",
      (select slug from church) as slug,
      (select id from chosen_ministry) as "ministryId",
      (select id from chosen_cycle) as "cycleId",
      (select id from first_event) as "eventId",
      coalesce((select id from ministry_block), (select id from any_block)) as "timeSlotId",
      (select id from cycle_assignment limit 1) as "assignmentId",
      coalesce((select id from persona_check), (select id from church_check)) as "checkId",
      coalesce(
        (select id from event_template where church_id = (select id from church) order by name, id limit 1),
        (select id from event_template where church_id = (select id from semente) order by name, id limit 1)) as "templateId",
      coalesce(
        (select source_template_time_block_id from usual_setup where ministry_id = (select id from chosen_ministry) order by source_template_time_block_id limit 1),
        (select source_template_time_block_id from usual_setup where church_id = (select id from semente) order by ministry_id, source_template_time_block_id limit 1)) as "blockId",
      coalesce(
        (select id from member where user_id = (select id from persona) and organization_id = (select id from church)),
        (select id from member where organization_id = (select id from church) order by role = 'admin' desc, created_at, id limit 1)) as "memberId",
      coalesce(
        (select id from invitation where organization_id = (select id from church) and status = 'pending' order by email, id limit 1),
        (select id from invitation where organization_id = (select id from semente) and status = 'pending' order by email, id limit 1)) as "invitationId",
      coalesce(
        (select id from ministry_invitation where invitee_user_id = (select id from persona) and status = 'pending' order by created_at, id limit 1),
        (select id from ministry_invitation where church_id = (select id from church) and status = 'pending' order by created_at, id limit 1),
        (select id from ministry_invitation where church_id = (select id from semente) and status = 'pending' order by created_at, id limit 1)) as "ministryInvitationId"
  `;
  // Only sides with billing have Terms of Use.
  const [terms] =
    await sql`select to_regclass('terms_version') is not null as found`;
  const [current] = terms?.found
    ? await sql`select version from terms_version order by effective_from desc, version limit 1`
    : [];
  const row = { ...rows[0], version: current?.version };
  return Object.fromEntries(
    Object.entries(row).filter((entry): entry is [string, string] =>
      Boolean(entry[1]),
    ),
  );
}

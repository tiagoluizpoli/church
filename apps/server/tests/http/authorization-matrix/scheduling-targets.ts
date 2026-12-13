import { env } from '@church/env/server';
import { sql } from 'drizzle-orm';
import type { MatrixWorld } from './world';
import { testDb } from '@/tests/integration/repositories/setup';

/**
 * The Scheduling targets every Scheduling row group shares, found once in the
 * seeded graph by natural key. Igreja Semente's Kids is the Ministry: Natália
 * and Otávio lead it, Rafael serves in it, and Alice Viana is a Kids
 * Volunteer on no schedule. Three Cycles exist: last month's (sent and
 * published, past), next month's (Kids published, holding the Swap requests)
 * and the one after (sent, availability asked, no Assignments).
 */
export interface SchedulingTargets {
  churchId: string;
  kidsId: string;
  publishedCycleId: string;
  upcomingCycleId: string;
  /** A free month after the draft Cycle, for a new Cycle. */
  freeMonth: { startDate: string; endDate: string };
  /**
   * A draft Cycle the matrix creates through the API, as the ChurchOwner,
   * for the month after the upcoming one, with Culto de Domingo applied.
   */
  draftCycleId: string;
  draftDates: { startDate: string; endDate: string };
  draftEvent: PlanningEvent;
  upcomingDates: { startDate: string; endDate: string };
  /** Culto de Quarta, with Culto de Domingo as the other Template. */
  templateId: string;
  otherTemplateId: string;
  /** Two Templates with a recorded precedence between them. */
  precedence: { templateId: string; otherTemplateId: string };
  templateTimeBlockId: string;
  /** The upcoming Cycle's first Event, its first Event Time Block. */
  sentEvent: PlanningEvent;
  /**
   * The upcoming Cycle's last Event, which the matrix cancels through the
   * API, and its second-to-last Event, whose first time block it cancels.
   */
  cancelledEvent: PlanningEvent;
  cancelledBlockEvent: PlanningEvent;
  /** Kids' Participation in that Event. */
  upcomingParticipationId: string;
  /** Rafael's Kids Assignment in the published Cycle. */
  assignmentId: string;
  shiftId: string;
  shiftRequirementId: string;
  participationId: string;
  /**
   * The published Cycle's first Assignment whose Shift needs its Role in
   * another sector too, and that sector's Shift Requirement. Every published
   * requirement is full, so the move answers SHIFT_REQUIREMENT_FULL.
   */
  movableAssignmentId: string;
  moveTargetRequirementId: string;
  /** Kids' first Shift and Shift Requirement in the upcoming Event. */
  upcomingShiftId: string;
  upcomingShiftRequirementId: string;
  publishedEventId: string;
  aliceVolunteerId: string;
  /** Patrícia Cardoso's open Swap request in the published Cycle. */
  swapRequestId: string;
  /** Rafael's availability check for the upcoming Cycle. */
  availabilityCheckId: string;
  /** Rafael's unread notification. */
  notificationId: string;
}

export interface PlanningEvent {
  cycleId: string;
  eventId: string;
  start: string;
  end: string;
  blocks: { id: string; label: string; startTime: string; endTime: string }[];
  /** The Event's first time block. */
  eventTimeBlockId: string;
}

type Row = Record<string, unknown>;

async function one(query: ReturnType<typeof sql>, description: string) {
  const { rows } = await testDb.execute<Row>(query);
  const row = rows[0];
  if (!row) throw new Error(`The development recipe has no ${description}.`);
  return row;
}

const text = (value: unknown) => String(value);
const iso = (value: unknown) => new Date(String(value)).toISOString();

function monthAfter(endDate: string) {
  const start = new Date(`${endDate}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() + 1);
  const end = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0),
  );
  const day = (date: Date) => date.toISOString().slice(0, 10);
  return { startDate: day(start), endDate: day(end) };
}

const RAFAEL = 'rafael.moura@igreja-semente.test';

interface EventAtInput {
  cycleId: string;
  /** 0 for the Cycle's first Event, -1 for its last, -2 the one before. */
  position: number;
}

async function eventAt({
  cycleId,
  position,
}: EventAtInput): Promise<PlanningEvent> {
  const order = position < 0 ? sql`start desc, id desc` : sql`start, id`;
  const offset = position < 0 ? -position - 1 : position;
  const event = await one(
    sql`select id, start, "end" from event
        where cycle_id = ${cycleId} and status in ('draft', 'scheduled')
        order by ${order} limit 1 offset ${offset}`,
    `Event ${position} in Cycle ${cycleId}`,
  );
  const { rows } = await testDb.execute<Row>(
    sql`select id, label, start_time, end_time from event_time_block
        where event_id = ${event.id} order by start_time, id`,
  );
  const blocks = rows.map((block) => ({
    id: text(block.id),
    label: text(block.label),
    startTime: iso(block.start_time),
    endTime: iso(block.end_time),
  }));
  const first = blocks[0];
  if (!first) throw new Error(`Event ${text(event.id)} has no time block.`);
  return {
    cycleId,
    eventId: text(event.id),
    start: iso(event.start),
    end: iso(event.end),
    blocks,
    eventTimeBlockId: first.id,
  };
}

function ownerHeaders({ personas }: MatrixWorld) {
  return {
    origin: env.CORS_ORIGIN,
    cookie: personas.churchOwner.cookie ?? '',
  };
}

interface ChurchOwnerCallInput {
  world: MatrixWorld;
  url: string;
  payload: object;
}

/** A setup call as the ChurchOwner, which must succeed. */
async function postAsChurchOwner({
  world,
  url,
  payload,
}: ChurchOwnerCallInput) {
  const response = await world.app.inject({
    method: 'POST',
    url,
    headers: ownerHeaders(world),
    payload,
  });
  if (response.statusCode >= 300) {
    throw new Error(`Matrix setup POST ${url} answered ${response.body}`);
  }
  return response;
}

interface CreateDraftCycleInput {
  world: MatrixWorld;
  dates: { startDate: string; endDate: string };
  templateId: string;
}

/** Creates a draft Cycle through the API as the ChurchOwner. */
async function createDraftCycle({
  world,
  dates,
  templateId,
}: CreateDraftCycleInput): Promise<string> {
  const created = await postAsChurchOwner({
    world,
    url: '/api/v1/admin/cycles',
    payload: { name: 'Matrix Draft Cycle', ...dates },
  });
  const { id } = created.json<{ id: string }>();
  await postAsChurchOwner({
    world,
    url: `/api/v1/admin/cycles/${id}/apply-templates`,
    payload: { templateIds: [templateId] },
  });
  return id;
}

/** Cancels an Event and another Event's first time block, as the ChurchOwner. */
async function cancelForHiding(
  world: MatrixWorld,
  {
    cancelledEvent,
    cancelledBlockEvent,
  }: Pick<SchedulingTargets, 'cancelledEvent' | 'cancelledBlockEvent'>,
) {
  const path = ({ cycleId, eventId }: PlanningEvent) =>
    `/api/v1/admin/cycles/${cycleId}/events/${eventId}`;
  await postAsChurchOwner({
    world,
    url: `${path(cancelledEvent)}/cancel`,
    payload: { confirmation: 'cancelar' },
  });
  await postAsChurchOwner({
    world,
    url: `${path(cancelledBlockEvent)}/event-time-blocks/${cancelledBlockEvent.eventTimeBlockId}/cancel`,
    payload: { confirmation: 'cancelar' },
  });
}

export async function findSchedulingTargets(
  world: MatrixWorld,
): Promise<SchedulingTargets> {
  const { seeded } = world;
  const churchId = seeded.church.id;
  const publishedCycleId = seeded.swapBoardCycle.id;
  const kids = await one(
    sql`select id from ministry where church_id = ${churchId} and name = 'Kids'`,
    'Kids Ministry',
  );
  const kidsId = text(kids.id);
  const upcoming = await one(
    sql`select id, start_date::text as start_date, end_date::text as end_date
        from cycle where church_id = ${churchId}
        order by start_date desc limit 1`,
    'upcoming Cycle',
  );
  const template = await one(
    sql`select id from event_template
        where church_id = ${churchId} and name = 'Culto de Quarta'`,
    'Template Culto de Quarta',
  );
  const otherTemplate = await one(
    sql`select id from event_template
        where church_id = ${churchId} and name = 'Culto de Domingo'`,
    'Template Culto de Domingo',
  );
  const templateBlock = await one(
    sql`select id from template_time_block
        where template_id = ${otherTemplate.id}
        order by "order", id limit 1`,
    'Culto de Domingo time block',
  );
  const sentEvent = await eventAt({ cycleId: text(upcoming.id), position: 0 });
  const cancelledEvent = await eventAt({
    cycleId: text(upcoming.id),
    position: -1,
  });
  const cancelledBlockEvent = await eventAt({
    cycleId: text(upcoming.id),
    position: -2,
  });
  await cancelForHiding(world, { cancelledEvent, cancelledBlockEvent });
  const upcomingParticipation = await one(
    sql`select id from ministry_participation
        where event_id = ${sentEvent.eventId} and ministry_id = ${kidsId}`,
    'Kids Participation in the upcoming Event',
  );
  const assignment = await one(
    sql`select a.id, a.shift_id, a.participation_id, a.shift_requirement_id,
               mp.event_id
        from assignment a
        join volunteer v on v.id = a.volunteer_id
        join "user" u on u.id = v.user_id
        join ministry_participation mp on mp.id = a.participation_id
        join event e on e.id = mp.event_id
        where u.email = ${RAFAEL} and e.cycle_id = ${publishedCycleId}
        order by e.start, a.id limit 1`,
    "Rafael's published Assignment",
  );
  const move = await one(
    sql`select a.id as assignment_id, sr.id as requirement_id
        from assignment a
        join shift_requirement own on own.id = a.shift_requirement_id
        join shift_requirement sr on sr.shift_id = own.shift_id
          and sr.role_id = own.role_id and sr.id <> own.id
        join ministry_participation mp on mp.id = a.participation_id
        join event e on e.id = mp.event_id
        where e.cycle_id = ${publishedCycleId} and a.status = 'pending'
        order by e.start, a.id, sr.id limit 1`,
    'published Assignment with another sector for its Role',
  );
  const upcomingRequirement = await one(
    sql`select sr.id, sr.shift_id from shift_requirement sr
        join shift s on s.id = sr.shift_id
        where sr.participation_id = ${upcomingParticipation.id}
        order by s.start_time, sr.id limit 1`,
    "Kids' upcoming Shift Requirement",
  );
  const precedence = await one(
    sql`select template_a_id, template_b_id from template_precedence
        where church_id = ${churchId}
        order by template_a_id, template_b_id limit 1`,
    'Template precedence',
  );
  const draftDates = monthAfter(text(upcoming.end_date));
  const draftCycleId = await createDraftCycle({
    world,
    dates: draftDates,
    templateId: text(otherTemplate.id),
  });
  const draftEvent = await eventAt({ cycleId: draftCycleId, position: 0 });
  const alice = await one(
    sql`select v.id from volunteer v join "user" u on u.id = v.user_id
        where u.email = 'alice.viana@igreja-semente.test'
          and v.church_id = ${churchId}`,
    'Volunteer Alice Viana',
  );
  const swap = await one(
    sql`select s.id from swap_request s
        join assignment a on a.id = s.assignment_id
        join volunteer v on v.id = a.volunteer_id
        join "user" u on u.id = v.user_id
        where u.email = 'patricia.cardoso@igreja-semente.test'
          and s.status = 'open'`,
    "Patrícia Cardoso's open Swap request",
  );
  const check = await one(
    sql`select ac.id from availability_check ac
        join ministry_membership mm on mm.id = ac.ministry_membership_id
        join volunteer v on v.id = mm.volunteer_id
        join "user" u on u.id = v.user_id
        where u.email = ${RAFAEL} and ac.cycle_id = ${upcoming.id}`,
    "Rafael's upcoming availability check",
  );
  const notification = await one(
    sql`select n.id from notification n join "user" u on u.id = n.user_id
        where u.email = ${RAFAEL} and n.read_at is null
        order by n.created_at, n.id limit 1`,
    "Rafael's unread notification",
  );
  return {
    churchId,
    kidsId,
    publishedCycleId,
    upcomingCycleId: text(upcoming.id),
    freeMonth: monthAfter(draftDates.endDate),
    draftCycleId,
    draftDates,
    draftEvent,
    upcomingDates: {
      startDate: text(upcoming.start_date),
      endDate: text(upcoming.end_date),
    },
    templateId: text(template.id),
    otherTemplateId: text(otherTemplate.id),
    precedence: {
      templateId: text(precedence.template_a_id),
      otherTemplateId: text(precedence.template_b_id),
    },
    templateTimeBlockId: text(templateBlock.id),
    sentEvent,
    cancelledEvent,
    cancelledBlockEvent,
    upcomingParticipationId: text(upcomingParticipation.id),
    assignmentId: text(assignment.id),
    shiftId: text(assignment.shift_id),
    shiftRequirementId: text(assignment.shift_requirement_id),
    participationId: text(assignment.participation_id),
    movableAssignmentId: text(move.assignment_id),
    moveTargetRequirementId: text(move.requirement_id),
    upcomingShiftId: text(upcomingRequirement.shift_id),
    upcomingShiftRequirementId: text(upcomingRequirement.id),
    publishedEventId: text(assignment.event_id),
    aliceVolunteerId: text(alice.id),
    swapRequestId: text(swap.id),
    availabilityCheckId: text(check.id),
    notificationId: text(notification.id),
  };
}

/** An instant shifted by whole minutes, as an ISO string. */
export function shiftedBy(instant: string, minutes: number): string {
  return new Date(new Date(instant).getTime() + minutes * 60_000).toISOString();
}

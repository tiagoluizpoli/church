import { randomUUID } from 'node:crypto';
import { parseCalendarDay, parseInstant, parseTimeOfDay } from '@lunalabs/time';
import { expect } from 'vitest';
import { buildPerson, CHURCH } from './church-modules';
import type { UserHeaderApp, UserHeaderCall } from './user-header-app';
import {
  buildMinistry,
  buildRole,
  buildSector,
} from '@/seeds/builders/ministry';
import { buildEventTemplate, buildUsualSetup } from '@/seeds/builders/planning';
import {
  buildAssignment,
  buildCycle,
  buildEvent,
  buildEventTimeBlocks,
  buildMinistryParticipation,
  buildShift,
  buildShiftRequirement,
} from '@/seeds/builders/scheduling';
import {
  buildMinistryMembership,
  buildVolunteer,
} from '@/seeds/builders/volunteer';
import { testDb as db } from '@/tests/integration/repositories/setup';

/** A wall clock of November 2026 in São Paulo, as the API takes it. */
export const november = (day: number, time: string) =>
  parseInstant({
    value: new Date(
      `2026-11-${String(day).padStart(2, '0')}T${time}:00-03:00`,
    ).toISOString(),
  });

type Bounds = readonly [string, string];

interface StaffedBlock {
  label: string;
  bounds: Bounds;
  /** Who is assigned, by the person's key; nobody when left out. */
  person?: 'vera' | 'caio';
}

interface StaffedEventInput {
  title: string;
  /** Of November. */
  day: number;
  bounds: Bounds;
  blocks: StaffedBlock[];
}

interface BuildSchedulingChurchInput {
  server: () => UserHeaderApp;
  churchId?: string;
  /** Its Owner. */
  as?: string;
  /** Starts every User id of the Church, so two Churches never share one. */
  prefix?: string;
}

/**
 * A Church that uses Volunteer Scheduling: one Ministry, with a Configuração
 * padrão that needs review, an Event group, an Open Cycle with a published
 * Schedule and answered availability, and a Draft Cycle. What the API can
 * write is written through it.
 */
export async function buildSchedulingChurch({
  server,
  churchId = CHURCH,
  as = 'olga',
  prefix = '',
}: BuildSchedulingChurchInput) {
  const key = (person: string) => `${prefix}${person}`;
  const ask = async (
    input: Omit<UserHeaderCall, 'as' | 'church'> & { as?: string },
  ) => {
    const response = await server().call({ as, church: churchId, ...input });
    if (response.statusCode >= 400) {
      throw new Error(`${input.method} ${input.path}: ${response.body}`);
    }
    return response.body ? response.json() : undefined;
  };

  const ministry = await buildMinistry({ db, churchId, name: 'Louvor' });
  const ministryId = ministry.id;
  const inMinistry = { db, churchId, ministryId };
  const role = await buildRole({ ...inMinistry, name: 'Voz' });
  const sector = await buildSector({ ...inMinistry, name: 'Palco' });
  const labels = new Map([
    [churchId, 'church'],
    [ministryId, 'ministry'],
    [role.id, 'role'],
    [sector.id, 'sector'],
  ]);
  const people: Record<string, { volunteerId: string; membershipId: string }> =
    {};
  for (const person of ['vera', 'caio', 'bento']) {
    const userId = key(person);
    await buildPerson({ key: userId, church: churchId });
    const { id: volunteerId } = await buildVolunteer({ db, churchId, userId });
    const { id: membershipId } = await buildMinistryMembership({
      ...inMinistry,
      volunteerId,
      ministryAccessLevel: 'volunteer',
      roleIds: [role.id],
    });
    people[person] = { volunteerId, membershipId };
    labels.set(volunteerId, person).set(membershipId, `${person} membership`);
  }
  /** A Church Member who is in no Ministry yet. */
  await buildPerson({ key: key('nina'), church: churchId });

  const { template, blocks } = await buildEventTemplate({
    db,
    churchId,
    name: 'Culto de domingo',
    recurrence: { kind: 'weekly', weekdays: [0] },
    blocks: [
      {
        label: 'Manhã',
        startTime: parseTimeOfDay({ value: '09:00' }),
        endTime: parseTimeOfDay({ value: '11:00' }),
      },
      {
        label: 'Noite',
        startTime: parseTimeOfDay({ value: '19:00' }),
        endTime: parseTimeOfDay({ value: '20:00' }),
      },
    ],
  });
  const [morning, night] = blocks;
  if (!morning || !night) throw new Error('The template has two blocks.');
  const setup = { ...inMinistry, serves: true };
  await buildUsualSetup({
    ...setup,
    id: randomUUID(),
    sourceTemplateTimeBlockId: morning.id,
    shiftSplit: { kind: 'equal', count: 2 },
    headcounts: [0, 1].map((shiftIndex) => ({
      shiftIndex,
      sectorId: sector.id,
      roleId: role.id,
      peopleNeeded: 2 - shiftIndex,
    })),
  });
  // Ends after its block: this one needs review.
  await buildUsualSetup({
    ...setup,
    id: randomUUID(),
    sourceTemplateTimeBlockId: night.id,
    shiftSplit: {
      kind: 'manual',
      spans: [{ startTime: '19:00', endTime: '21:00' }],
    } as never,
    headcounts: [],
  });
  await ask({
    method: 'PUT',
    path: `/ministries/${ministryId}/event-groups`,
    payload: {
      groups: [{ name: 'Domingos', templateIds: [template.id] }],
      catchAllName: 'Demais',
    },
  });

  const open = await buildCycle({
    db,
    churchId,
    name: 'Novembro',
    startDate: parseCalendarDay({ value: '2026-11-01' }),
    endDate: parseCalendarDay({ value: '2026-11-30' }),
    state: 'open',
  });
  const cycleId = open.id;
  labels.set(cycleId, 'November').set(template.id, 'template');

  /** A scheduled Event, each block with one Shift and at most one person. */
  const staffedEvent = async ({
    title,
    day,
    bounds: [start, end],
    blocks: staffed,
  }: StaffedEventInput) => {
    const shiftIds: string[] = [];
    const { id: eventId } = await buildEvent({
      db,
      churchId,
      cycleId,
      title,
      start: november(day, start),
      end: november(day, end),
      status: 'scheduled',
    });
    labels.set(eventId, title);
    const builtBlocks = await buildEventTimeBlocks({
      db,
      churchId,
      blocks: staffed.map(({ label, bounds }) => ({
        eventId,
        label,
        start: november(day, bounds[0]),
        end: november(day, bounds[1]),
      })),
    });
    const { id: participationId } = await buildMinistryParticipation({
      ...inMinistry,
      eventId,
      state: 'preparing',
      eventTimeBlockIds: builtBlocks.map(({ id }) => id),
    });
    labels.set(participationId, `${title} Schedule`);
    for (const [index, { label, bounds, person }] of staffed.entries()) {
      const block = builtBlocks[index];
      if (!block) throw new Error(`${title} has no block ${label}.`);
      const name = `${title} ${label}`;
      const inSchedule = { db, churchId, participationId };
      const { id: shiftId } = await buildShift({
        ...inSchedule,
        eventTimeBlockId: block.id,
        start: november(day, bounds[0]),
        end: november(day, bounds[1]),
      });
      const inShift = { ...inSchedule, shiftId, roleId: role.id };
      const { id: requirementId } = await buildShiftRequirement({
        ...inShift,
        sectorId: sector.id,
        peopleNeeded: 1,
      });
      shiftIds.push(shiftId);
      labels
        .set(block.id, name)
        .set(shiftId, `${name} Shift`)
        .set(requirementId, `${name} need`);
      const volunteerId = person && people[person]?.volunteerId;
      if (!volunteerId) continue;
      const { id: assignmentId } = await buildAssignment({
        ...inShift,
        shiftRequirementId: requirementId,
        volunteerId,
        status: 'pending',
      });
      labels.set(assignmentId, `${person} in ${name}`);
    }
    return { eventId, blockIds: builtBlocks.map(({ id }) => id), shiftIds };
  };

  return {
    ask,
    as,
    churchId,
    cycleId,
    key,
    labels,
    ministryId,
    people,
    roleId: role.id,
    staffedEvent,
    templateId: template.id,
    /** Every Assignment is told once, as it is after the first publish. */
    publish: () =>
      ask({
        method: 'POST',
        path: `/assign/cycles/${cycleId}/publish?ministryId=${ministryId}`,
        payload: { confirmBelowFull: true },
      }),
    /** Asks for availability, and Vera answers that she can't serve in this Shift. */
    askAvailability: async (shiftIds: string[]) => {
      await ask({
        method: 'POST',
        path: `/prepare/cycles/${cycleId}/ask-availability`,
        payload: { ministryId, answerBy: '2026-11-05' },
      });
      const vera = key('vera');
      const { checks } = await ask({
        as: vera,
        method: 'GET',
        path: '/volunteer/availability-checks',
      });
      expect(checks).toHaveLength(1);
      await ask({
        as: vera,
        method: 'PUT',
        path: `/volunteer/availability-checks/${checks[0].id}/answer`,
        payload: { shiftIds, wholeDayDates: [] },
      });
      return checks[0].id as string;
    },
  };
}

export type SchedulingChurch = Awaited<
  ReturnType<typeof buildSchedulingChurch>
>;

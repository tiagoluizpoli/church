import { today } from '@church/time';
import { listedMinistryId } from '../_people';
import {
  api,
  openCycle,
  perSide,
  seededCycle,
  setup,
  TIME_ZONE,
} from './helpers';
import { act, signInAs } from '@/journey';

interface Requirement {
  id: string;
  roleId: string;
}
interface Shift {
  shift: { id: string };
  requirements: Requirement[];
  eligibleVolunteers: {
    volunteerId: string;
    answerState: string;
    conflict: unknown;
  }[];
}
interface BuilderEvent {
  event: { title: string; start: string };
  eventTimeBlocks: {
    eventTimeBlock: { label?: string; startTime: string };
    shifts: Shift[];
  }[];
}
interface Builder {
  events: BuilderEvent[];
  volunteers: { volunteerId: string; qualifiedRoleIds: string[] }[];
}

export interface ClashFixture {
  cycleId: string;
  /** Church-local day of the Sunday whose 18:30 service the move lands on. */
  sunday: string;
}

/**
 * On the seeded upcoming Sent Cycle, the Kids leader assigns one Volunteer
 * to Kids on the first "Culto de Quarta" and on the 18:30 service of the
 * first "Culto de Domingo" (draft Assignments count for clashes). Moving that
 * Wednesday to the Sunday at 18:30 then clashes. Starts and ends signed in
 * as the Church Owner, on the Cycle.
 */
export function clashOnUpcomingCycle() {
  const ids = perSide<{ cycleId: string; kids: string }>();
  const fixture = perSide<ClashFixture>();
  return {
    fixture,
    steps: [
      setup('find the upcoming Cycle and Kids', ids, async (context) => ({
        cycleId: await seededCycle(context, 'sent'),
        kids: await listedMinistryId(context.api, 'Kids'),
      })),
      signInAs('ministry-admin'),
      setup(
        'assign one Volunteer on Wednesday and Sunday',
        fixture,
        async (context) => {
          const { cycleId, kids } = ids.get(context.side);
          const builder = await api<Builder>(
            context,
            'GET',
            `/api/v1/assign/cycles/${cycleId}/builder?ministryId=${kids}`,
          );
          const byStart = [...builder.events].sort((a, b) =>
            a.event.start.localeCompare(b.event.start),
          );
          const shiftOf = (title: string, label?: string) => {
            const found = byStart
              .filter(({ event }) => event.title === title)
              .flatMap((event) =>
                event.eventTimeBlocks
                  .filter(
                    ({ eventTimeBlock, shifts }) =>
                      shifts.length > 0 &&
                      (!label || eventTimeBlock.label === label),
                  )
                  .map((block) => ({ event, shift: block.shifts[0] as Shift })),
              )[0];
            if (!found)
              throw new Error(`no Kids shift on ${title} ${label ?? ''}`);
            return found;
          };
          const wednesday = shiftOf('Culto de Quarta');
          const sunday = shiftOf('Culto de Domingo', 'Culto 18:30');
          const free = (shift: Shift) =>
            new Set(
              shift.eligibleVolunteers
                .filter((v) => v.answerState !== 'unavailable' && !v.conflict)
                .map((v) => v.volunteerId),
            );
          const onWednesday = free(wednesday.shift);
          const onSunday = free(sunday.shift);
          const pick = builder.volunteers
            .map((volunteer) => {
              const requirementIn = (shift: Shift) =>
                shift.requirements.find((r) =>
                  volunteer.qualifiedRoleIds.includes(r.roleId),
                );
              return {
                volunteer,
                wednesday: requirementIn(wednesday.shift),
                sunday: requirementIn(sunday.shift),
              };
            })
            .find(
              (option) =>
                option.wednesday &&
                option.sunday &&
                onWednesday.has(option.volunteer.volunteerId) &&
                onSunday.has(option.volunteer.volunteerId),
            );
          if (!pick?.wednesday || !pick.sunday) {
            throw new Error('no Kids Volunteer free on both services');
          }
          for (const [shift, requirement] of [
            [wednesday.shift, pick.wednesday],
            [sunday.shift, pick.sunday],
          ] as const) {
            await api(
              context,
              'POST',
              `/api/v1/assign/shifts/${shift.shift.id}/assignments`,
              {
                volunteerId: pick.volunteer.volunteerId,
                shiftRequirementId: requirement.id,
              },
            );
          }
          return {
            cycleId,
            sunday: today({
              instant: sunday.event.event.start as never,
              timeZone: TIME_ZONE,
            }),
          };
        },
      ),
      signInAs('church-owner'),
      openCycle('open the upcoming Cycle', (side) => fixture.get(side).cycleId),
    ],
  };
}

/** Chooses a menu item on the first "Culto de Quarta" row. */
export function onFirstWednesday(item: string) {
  return act(
    `choose ${item} on the first Culto de Quarta`,
    async ({ page }) => {
      await page
        .getByRole('button', { name: 'Ações de Culto de Quarta', exact: true })
        .first()
        .click();
      await page.getByRole('menuitem', { name: item }).click();
      await page.getByRole('menu').waitFor({ state: 'detached' });
    },
  );
}

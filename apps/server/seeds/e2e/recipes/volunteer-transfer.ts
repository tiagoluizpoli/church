import { addCalendarDays, type CalendarDay } from '@lunalabs/time';
import { buildAssignment, buildCycle } from '../../builders/scheduling';
import type { SeedRecipeLoadInput } from '../../recipe';
import {
  type CreateJourneyRecipeInput,
  E2E_JOURNEY_RECIPE_NAMES,
  journeyIdentity,
} from '../journey-keys';
import type { E2eJourneyRecipe } from '../journey-recipe';
import {
  type AssignChurch,
  type AssignChurchPlan,
  assignChurchRootKinds,
  buildAssignChurch,
  EVENT_END_TIME,
  EVENT_START_TIME,
  mergeRootKinds,
} from './assign-church';
import {
  type AssignCycleSummary,
  type AssignEvent,
  buildAssignEvent,
} from './assign-event';
import { cycleWindow } from './scheduling-cycle-window';

/**
 * The starting graph of the Volunteer Transfer journey (#65): two Churches
 * and one User who is an active Volunteer of Church B, holding a future
 * Assignment on Church B's one Porter seat, and not yet in Church A. The
 * journey itself mints Church A's paired Church and Ministry Invitation,
 * accepts only its Church half (the church-only partial acceptance), and
 * walks the transfer from the pending Ministry half through the product
 * (#1447): direct add means no Ministry Invitation ever goes to an existing
 * Church Member.
 */

const RECIPE_NAME = E2E_JOURNEY_RECIPE_NAMES.volunteerTransfer;
const CHURCH_A_SCOPE = 'a';
const CHURCH_B_SCOPE = 'b';
/** Days after the anchor: inside the cycle window, always in the future. */
const SEAT_EVENT_OFFSET_DAYS = 14;

/** Church A's ChurchAdmin mints the paired invitation the journey redeems. */
const CHURCH_A_PLAN = {
  ministries: {
    worship: {
      name: 'Louvor',
      roles: { usher: 'Recepcionista' },
      sectors: { main: 'Principal' },
    },
  },
  personas: {
    admin: {
      name: 'Ana Arruda',
      churchAccessLevel: 'admin',
      memberships: [{ ministry: 'worship', accessLevel: 'leader', roles: [] }],
    },
  },
  pool: {},
} as const satisfies AssignChurchPlan;

/** Church B's ChurchAdmin reads the vacated schedule; `transferee` is the
 * journey's User. */
const CHURCH_B_PLAN = {
  ministries: {
    hospitality: {
      name: 'Hospitalidade',
      roles: { porter: 'Porteiro' },
      sectors: { main: 'Principal' },
    },
  },
  personas: {
    admin: {
      name: 'Bruno Brito',
      churchAccessLevel: 'admin',
      memberships: [
        {
          ministry: 'hospitality',
          accessLevel: 'leader',
          roles: [],
        },
      ],
    },
    transferee: {
      name: 'Tereza Toledo',
      churchAccessLevel: 'member',
      memberships: [
        {
          ministry: 'hospitality',
          accessLevel: 'volunteer',
          roles: ['porter'],
        },
      ],
    },
  },
  pool: {},
} as const satisfies AssignChurchPlan;

const ROOT_KINDS = mergeRootKinds({
  rootKinds: [
    assignChurchRootKinds({ plan: CHURCH_A_PLAN, scope: CHURCH_A_SCOPE }),
    assignChurchRootKinds({ plan: CHURCH_B_PLAN, scope: CHURCH_B_SCOPE }),
  ],
});

/** The Church B seat the transferee holds and the transfer vacates. */
export interface VolunteerTransferSeat {
  cycle: AssignCycleSummary;
  event: AssignEvent<'porter'>;
  assignmentId: string;
}

export interface VolunteerTransferJourney {
  anchor: CalendarDay;
  churchA: AssignChurch<typeof CHURCH_A_PLAN>;
  /** `personas.transferee` is the journey's User. */
  churchB: AssignChurch<typeof CHURCH_B_PLAN>;
  seat: VolunteerTransferSeat;
}

export function createVolunteerTransferRecipe({
  journeyKey,
  anchor,
}: CreateJourneyRecipeInput): E2eJourneyRecipe<VolunteerTransferJourney> {
  const { idOf, tag, rootsOf } = journeyIdentity({
    recipeName: RECIPE_NAME,
    journeyKey,
  });

  async function load({
    db,
  }: SeedRecipeLoadInput): Promise<VolunteerTransferJourney> {
    const churchA = await buildAssignChurch({
      db,
      idOf,
      tag,
      plan: CHURCH_A_PLAN,
      scope: CHURCH_A_SCOPE,
    });
    const churchB = await buildAssignChurch({
      db,
      idOf,
      tag,
      plan: CHURCH_B_PLAN,
      scope: CHURCH_B_SCOPE,
    });
    const { transferee } = churchB.personas;

    // A draft cycle whose one Event is still being prepared, as a Ministry
    // leader's in-progress schedule is; the transfer withdraws any active
    // Assignment on a future Event Time Block, whatever the cycle's state.
    const churchId = churchB.church.id;
    const { hospitality } = churchB.ministries;
    const window = cycleWindow({ anchor });
    const cycle = await buildCycle({
      db,
      churchId,
      id: idOf({ kind: 'cycle' }),
      name: 'Ciclo Trimestral',
      startDate: window.startDate,
      endDate: window.endDate,
      state: 'draft',
    });
    const event = await buildAssignEvent({
      db,
      idOf,
      churchId,
      cycleId: cycle.id,
      ministryId: hospitality.id,
      key: 'seat',
      title: 'Culto de Transferência',
      day: addCalendarDays({ day: anchor, days: SEAT_EVENT_OFFSET_DAYS }),
      startTime: EVENT_START_TIME,
      endTime: EVENT_END_TIME,
      eventStatus: 'draft',
      participationState: 'preparing',
      requirements: {
        porter: {
          roleId: hospitality.roles.porter.id,
          peopleNeeded: 1,
          sectorId: hospitality.sectors.main.id,
        },
      },
    });
    const assignment = await buildAssignment({
      db,
      churchId,
      participationId: event.participationId,
      shiftId: event.shiftId,
      shiftRequirementId: event.requirements.porter.id,
      volunteerId: transferee.volunteerId,
      roleId: hospitality.roles.porter.id,
      id: idOf({ kind: 'assignment:seat' }),
      status: 'draft',
    });

    return {
      anchor,
      churchA,
      churchB,
      seat: {
        cycle: { id: cycle.id, name: cycle.name },
        event,
        assignmentId: assignment.id,
      },
    };
  }

  return {
    name: RECIPE_NAME,
    roots: rootsOf({ rootKinds: ROOT_KINDS }),
    load,
  };
}

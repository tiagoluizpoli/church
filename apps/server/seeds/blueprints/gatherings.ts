import type { Recurrence } from '../../src/domain/recurrence';
import { ESTACIONAMENTO } from './directory/estacionamento';
import { INTERCESSAO } from './directory/intercessao';
import { KIDS } from './directory/kids';
import { PROJECAO } from './directory/projecao';
import type { MinistryBlueprint } from './directory/types';

/** Every recurring TemplateTimeBlock, named by weekday and start. */
export type GatheringBlockKey =
  | 'sunday-08:00'
  | 'sunday-10:30'
  | 'sunday-18:30'
  | 'wednesday-20:00'
  | 'day15-07:00'
  | 'first-sunday-08:00'
  | 'first-sunday-10:30'
  | 'first-sunday-18:30';

export interface TemplateTimeBlockBlueprint {
  key: GatheringBlockKey;
  label: string;
  /** TimeOfDay `HH:mm` in the Church Timezone. */
  startTime: string;
  endTime: string;
  /** Público: a Regular Activity of the Church Programme. Private when absent. */
  isPublic?: boolean;
  /** Free-text place. */
  place?: string;
  /** The label of one of the Church's addresses, as the place. */
  placeAddress?: string;
}

/** A recurring gathering: applied to a cycle, one Event per day its Recurrence names. */
export interface EventTemplateBlueprint {
  name: string;
  recurrence: Recurrence;
  blocks: readonly TemplateTimeBlockBlueprint[];
}

/** One staffed post per Shift: a Role within a Sector. */
export interface StaffingNeed<
  TRole extends string = string,
  TSector extends string = string,
> {
  role: TRole;
  sector: TSector;
  peopleNeeded: number;
  /** Lands on the materialized ShiftRequirement; a profile has no notes. */
  notes?: string;
}

/**
 * A Ministry's UsualSetup: every TemplateTimeBlock is declared, `null`
 * when the Ministry does not serve it. Each served TemplateTimeBlock is one Shift.
 */
export interface MinistryServingRule<
  TRole extends string = string,
  TSector extends string = string,
> {
  ministry: MinistryBlueprint<TRole, TSector>;
  blocks: Record<
    GatheringBlockKey,
    readonly StaffingNeed<TRole, TSector>[] | null
  >;
}

export function serveGatherings<TRole extends string, TSector extends string>(
  rule: MinistryServingRule<TRole, TSector>,
): MinistryServingRule {
  return rule;
}

export interface DynamicParticipationBlueprint<
  TRole extends string = string,
  TSector extends string = string,
> {
  ministry: MinistryBlueprint<TRole, TSector>;
  needs: readonly StaffingNeed<TRole, TSector>[];
}

export function participate<TRole extends string, TSector extends string>(
  participation: DynamicParticipationBlueprint<TRole, TSector>,
): DynamicParticipationBlueprint {
  return participation;
}

/**
 * A monthly gathering, created by hand in the cycle as a dynamic Event: no
 * EventTemplate or profile stands behind it, since monthly recurrence does
 * not exist.
 */
export interface DynamicEventBlueprint {
  title: string;
  weekday: number;
  /** Which matching weekday of the month, 1-based; every month has a 4th. */
  occurrence: 1 | 2 | 3 | 4;
  label: string;
  startTime: string;
  endTime: string;
  participations: readonly DynamicParticipationBlueprint[];
}

export interface GatheringsBlueprint {
  templates: readonly EventTemplateBlueprint[];
  /** Template names: `winner` beats `loser` where their Recurrences share a day and blocks overlap. */
  precedences: readonly { winner: string; loser: string }[];
  servingRules: readonly MinistryServingRule[];
  dynamicEvents: readonly DynamicEventBlueprint[];
}

const KIDS_BLOCK = [
  { role: 'Líder', sector: 'Kids', peopleNeeded: 1 },
  { role: 'Auxiliar', sector: 'Kids', peopleNeeded: 7 },
  { role: 'Líder', sector: 'Maternal', peopleNeeded: 1 },
  { role: 'Auxiliar', sector: 'Maternal', peopleNeeded: 3 },
] as const;

/** Projeção runs one operator in the Templo and one in Kids; Sunday at 08:00 has no Kids. */
const PROJECAO_TWO_PLACEMENTS = [
  { role: 'Operador de Projeção', sector: 'Templo', peopleNeeded: 1 },
  { role: 'Operador de Projeção', sector: 'Kids', peopleNeeded: 1 },
] as const;

/** Igreja Semente's gatherings, in America/Sao_Paulo. */
export const IGREJA_SEMENTE_GATHERINGS: GatheringsBlueprint = {
  templates: [
    {
      name: 'Culto de Domingo',
      recurrence: { kind: 'weekly', weekdays: [0] },
      blocks: [
        {
          key: 'sunday-08:00',
          label: 'Culto 08:00',
          startTime: '08:00',
          endTime: '09:30',
          isPublic: true,
          placeAddress: 'Templo',
        },
        {
          key: 'sunday-10:30',
          label: 'Culto 10:30',
          startTime: '10:30',
          endTime: '12:30',
          isPublic: true,
          placeAddress: 'Templo',
        },
        {
          key: 'sunday-18:30',
          label: 'Culto 18:30',
          startTime: '18:30',
          endTime: '20:30',
          isPublic: true,
          placeAddress: 'Salão anexo',
        },
      ],
    },
    {
      name: 'Culto de Quarta',
      recurrence: { kind: 'weekly', weekdays: [3] },
      blocks: [
        {
          key: 'wednesday-20:00',
          label: 'Culto 20:00',
          startTime: '20:00',
          endTime: '22:00',
        },
      ],
    },
    {
      // A day-of-month template: the 15th of every month, unstaffed.
      name: 'Oração do Dia 15',
      recurrence: {
        kind: 'monthly',
        entries: [{ kind: 'dayOfMonth', day: 15 }],
      },
      blocks: [
        {
          key: 'day15-07:00',
          label: 'Oração 07:00',
          startTime: '07:00',
          endTime: '08:00',
        },
      ],
    },
    {
      // Wins over the weekly Sunday template: on the 1st Sunday each service is
      // the Santa Ceia, at the same times and places, so the Culto de Domingo is
      // not held; every Ministry serves each block as it serves that service.
      name: 'Santa Ceia (1º Domingo)',
      recurrence: {
        kind: 'monthly',
        entries: [{ kind: 'nthWeekday', ordinal: 1, weekday: 0 }],
      },
      blocks: [
        {
          key: 'first-sunday-08:00',
          label: 'Santa Ceia 08:00',
          startTime: '08:00',
          endTime: '09:30',
          isPublic: true,
          placeAddress: 'Templo',
        },
        {
          key: 'first-sunday-10:30',
          label: 'Santa Ceia 10:30',
          startTime: '10:30',
          endTime: '12:30',
          isPublic: true,
          placeAddress: 'Templo',
        },
        {
          key: 'first-sunday-18:30',
          label: 'Santa Ceia 18:30',
          startTime: '18:30',
          endTime: '20:30',
          isPublic: true,
          placeAddress: 'Salão anexo',
        },
      ],
    },
  ],
  precedences: [
    { winner: 'Santa Ceia (1º Domingo)', loser: 'Culto de Domingo' },
  ],
  servingRules: [
    serveGatherings({
      ministry: PROJECAO,
      blocks: {
        'sunday-08:00': [
          { role: 'Operador de Projeção', sector: 'Templo', peopleNeeded: 1 },
        ],
        'sunday-10:30': PROJECAO_TWO_PLACEMENTS,
        'sunday-18:30': PROJECAO_TWO_PLACEMENTS,
        'wednesday-20:00': PROJECAO_TWO_PLACEMENTS,
        'day15-07:00': null,
        'first-sunday-08:00': [
          { role: 'Operador de Projeção', sector: 'Templo', peopleNeeded: 1 },
        ],
        'first-sunday-10:30': PROJECAO_TWO_PLACEMENTS,
        'first-sunday-18:30': PROJECAO_TWO_PLACEMENTS,
      },
    }),
    serveGatherings({
      ministry: KIDS,
      blocks: {
        'sunday-08:00': null,
        'sunday-10:30': KIDS_BLOCK,
        'sunday-18:30': KIDS_BLOCK,
        'wednesday-20:00': KIDS_BLOCK,
        'day15-07:00': null,
        'first-sunday-08:00': null,
        'first-sunday-10:30': KIDS_BLOCK,
        'first-sunday-18:30': KIDS_BLOCK,
      },
    }),
    serveGatherings({
      ministry: INTERCESSAO,
      blocks: {
        'sunday-08:00': [
          { role: 'Intercessor', sector: 'Sala de Oração', peopleNeeded: 8 },
        ],
        'sunday-10:30': [
          { role: 'Intercessor', sector: 'Sala de Oração', peopleNeeded: 8 },
        ],
        'sunday-18:30': [
          { role: 'Intercessor', sector: 'Sala de Oração', peopleNeeded: 8 },
        ],
        'wednesday-20:00': [
          { role: 'Intercessor', sector: 'Sala de Oração', peopleNeeded: 8 },
        ],
        'day15-07:00': null,
        'first-sunday-08:00': [
          { role: 'Intercessor', sector: 'Sala de Oração', peopleNeeded: 8 },
        ],
        'first-sunday-10:30': [
          { role: 'Intercessor', sector: 'Sala de Oração', peopleNeeded: 8 },
        ],
        'first-sunday-18:30': [
          { role: 'Intercessor', sector: 'Sala de Oração', peopleNeeded: 8 },
        ],
      },
    }),
    serveGatherings({
      ministry: ESTACIONAMENTO,
      blocks: {
        'sunday-08:00': [
          {
            role: 'Orientador de Estacionamento',
            sector: 'Pátio',
            peopleNeeded: 4,
          },
        ],
        'sunday-10:30': [
          {
            role: 'Orientador de Estacionamento',
            sector: 'Pátio',
            peopleNeeded: 4,
          },
        ],
        'sunday-18:30': [
          {
            role: 'Orientador de Estacionamento',
            sector: 'Pátio',
            peopleNeeded: 4,
          },
        ],
        'wednesday-20:00': [
          {
            role: 'Orientador de Estacionamento',
            sector: 'Pátio',
            peopleNeeded: 4,
          },
        ],
        'day15-07:00': null,
        'first-sunday-08:00': [
          {
            role: 'Orientador de Estacionamento',
            sector: 'Pátio',
            peopleNeeded: 4,
          },
        ],
        'first-sunday-10:30': [
          {
            role: 'Orientador de Estacionamento',
            sector: 'Pátio',
            peopleNeeded: 4,
          },
        ],
        'first-sunday-18:30': [
          {
            role: 'Orientador de Estacionamento',
            sector: 'Pátio',
            peopleNeeded: 4,
          },
        ],
      },
    }),
  ],
  dynamicEvents: [
    {
      title: 'Encontro Teens',
      weekday: 6,
      occurrence: 4,
      label: 'Encontro Teens',
      startTime: '19:00',
      endTime: '21:00',
      participations: [
        participate({
          ministry: PROJECAO,
          needs: [
            { role: 'Operador de Projeção', sector: 'Templo', peopleNeeded: 1 },
          ],
        }),
      ],
    },
  ],
};

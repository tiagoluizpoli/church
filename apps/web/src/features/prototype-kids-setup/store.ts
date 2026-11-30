// PROTOTYPE (wayfinder #1095): in-memory fake data for the Kids setup screens. Never merge.
// One module store so a switch flipped in Ministry settings shows up in the Kids area at once.
import { useSyncExternalStore } from 'react';

export interface ProtoRoom {
  id: string;
  name: string;
  ministry: string;
  ageMin: number | null;
  ageMax: number | null;
  leadMin: number;
  max: number | null;
  perVolunteer: number | null;
  hasPublishedShift: boolean;
}

export interface ProtoPoint {
  id: string;
  name: string;
  roomIds: string[];
  output: 'virtual' | 'printer';
  archived: boolean;
}

export interface ProtoGuardian {
  name: string;
  hasApp: boolean;
}

export interface ProtoChild {
  id: string;
  name: string;
  age: string;
  guardians: ProtoGuardian[];
  placementRoomId: string | null;
  ageRoomId: string | null;
  restriction: { guardian: string; reason: string } | null;
  care: string[];
  attendance: { date: string; room: string; inBy: string; outAt: string }[];
}

export interface ProtoVisitor {
  id: string;
  guardian: string;
  phone: string;
  children: string[];
  lastCheckin: string;
  daysLeft: number;
}

export interface ProtoState {
  /** Ministry id → name, for every Ministry with check-in on. */
  checkinMinistries: Record<string, { name: string; wrapUp: number }>;
  rooms: ProtoRoom[];
  points: ProtoPoint[];
  settings: {
    callAfter: number;
    dropWindow: number;
    guardianTag: 'sem-app' | 'sempre' | 'nunca';
  };
  signupOpen: boolean;
  bigScreenSectorId: string | null;
  children: ProtoChild[];
  visitors: ProtoVisitor[];
  /** Placements dropped when a Room was un-Roomed (S14), shown on the checklist. */
  droppedPlacements: { room: string; count: number }[];
  serviceRunning: boolean;
}

export const BIG_SCREEN_SECTORS = [
  { id: 'projecao', name: 'Projeção', ministry: 'Mídia' },
  { id: 'som', name: 'Som', ministry: 'Mídia' },
  { id: 'recepcao', name: 'Recepção', ministry: 'Boas-vindas' },
];

const seeded = (): ProtoState => ({
  checkinMinistries: { 'm-kids': { name: 'Kids', wrapUp: 30 } },
  rooms: [
    room('bercario', 'Berçário', 0, 1, 8, 3, true),
    room('maternal', 'Maternal', 2, 3, 12, 4, true),
    room('kids46', 'Kids 4-6', 4, 6, 20, 6, true),
    room('kids710', 'Kids 7-10', 7, 10, 25, 8, false),
    room('apoio', 'Sala de apoio', null, null, 6, null, true),
  ],
  points: [
    {
      id: 'p-03',
      name: 'Kids 0-3',
      roomIds: ['bercario', 'maternal'],
      output: 'virtual',
      archived: false,
    },
    {
      id: 'p-410',
      name: 'Kids 4-10',
      roomIds: ['kids46', 'apoio'],
      output: 'virtual',
      archived: false,
    },
  ],
  settings: { callAfter: 2, dropWindow: 30, guardianTag: 'sem-app' },
  signupOpen: true,
  bigScreenSectorId: null,
  children: CHILDREN,
  visitors: [
    visitor('v1', 'Marcos Lima', '(11) 98812-4410', ['Davi'], '23/11', 23),
    visitor(
      'v2',
      'Patrícia Gomes',
      '(11) 97730-1188',
      ['Lia', 'Theo'],
      '23/11',
      23,
    ),
    visitor('v3', 'Rogério Alves', '(11) 99102-7733', ['Benício'], '16/11', 16),
    visitor('v4', 'Simone Rocha', '(11) 98455-0921', ['Manu'], '09/11', 9),
  ],
  droppedPlacements: [],
  serviceRunning: false,
});

const empty = (): ProtoState => ({
  ...seeded(),
  checkinMinistries: {},
  rooms: [],
  points: [],
  children: [],
  visitors: [],
});

// Assigned at the bottom: the seed data constants are declared below.
let state: ProtoState;
const listeners = new Set<() => void>();

export function update(change: (s: ProtoState) => Partial<ProtoState>) {
  state = { ...state, ...change(state) };
  sessionStorage.setItem(KEY, JSON.stringify(state));
  for (const l of listeners) l();
}

export function resetTo(kind: 'seeded' | 'empty') {
  update(() => (kind === 'seeded' ? seeded() : empty()));
}

export function useProto(): ProtoState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

export const roomName = (s: ProtoState, id: string | null) =>
  s.rooms.find((r) => r.id === id)?.name ?? '';

export const ageLabel = (r: ProtoRoom) =>
  r.ageMin === null
    ? 'Sem faixa (só por troca)'
    : `${r.ageMin} a ${r.ageMax} anos`;

export interface ChecklistItem {
  id: string;
  done: boolean;
  title: string;
  gaps: { text: string; fix: string; tela?: string; href?: string }[];
}

/** S4: same list for every Church, never a block. */
export function checklist(s: ProtoState): ChecklistItem[] {
  const live = s.points.filter((p) => !p.archived);
  const unserved = s.rooms.filter(
    (r) => !live.some((p) => p.roomIds.includes(r.id)),
  );
  const noShift = s.rooms.filter((r) => !r.hasPublishedShift);
  const on = Object.keys(s.checkinMinistries).length > 0;
  return [
    {
      id: 'on',
      done: on,
      title: 'Check-in ligado em um ministério',
      gaps: on
        ? []
        : [
            {
              text: 'Nenhum ministério tem o check-in ligado',
              fix: 'Ligar em Ministérios',
              href: '/app/ministries',
            },
          ],
    },
    {
      id: 'rooms',
      done: s.rooms.length > 0,
      title: 'Pelo menos uma sala',
      gaps: s.rooms.length
        ? []
        : [
            {
              text: 'Nenhum setor está marcado como sala',
              fix: 'Marcar na Estrutura do ministério',
              href: '/app/ministries',
            },
          ],
    },
    {
      id: 'points',
      done: s.rooms.length > 0 && unserved.length === 0,
      title: 'Um ponto de check-in para cada sala',
      gaps: unserved.map((r) => ({
        text: `Nenhum ponto atende ${r.name}`,
        fix: 'Escolher um ponto',
        tela: 'pontos',
      })),
    },
    {
      id: 'shifts',
      done: s.rooms.length > 0 && noShift.length === 0,
      title: 'Uma escala publicada em cada sala',
      gaps: noShift.map((r) => ({
        text: `${r.name} não tem turno publicado, então não abre sozinha`,
        fix: 'Abrir escalas',
        href: '/app/schedules',
      })),
    },
    ...(s.droppedPlacements.length
      ? [
          {
            id: 'dropped',
            done: false,
            title: 'Salas fixas removidas',
            gaps: s.droppedPlacements.map((d) => ({
              text: `${d.count} crianças tinham sala fixa em ${d.room}`,
              fix: 'Rever crianças',
              tela: 'criancas',
            })),
          },
        ]
      : []),
  ];
}

function room(
  id: string,
  name: string,
  ageMin: number | null,
  ageMax: number | null,
  max: number,
  perVolunteer: number | null,
  hasPublishedShift: boolean,
): ProtoRoom {
  return {
    id,
    name,
    ministry: 'Kids',
    ageMin,
    ageMax,
    leadMin: 30,
    max,
    perVolunteer,
    hasPublishedShift,
  };
}

function visitor(
  id: string,
  guardian: string,
  phone: string,
  children: string[],
  lastCheckin: string,
  daysLeft: number,
): ProtoVisitor {
  return { id, guardian, phone, children, lastCheckin, daysLeft };
}

const g = (name: string, hasApp = true): ProtoGuardian => ({ name, hasApp });
const att = (date: string, room: string, inBy: string, outAt: string) => ({
  date,
  room,
  inBy,
  outAt,
});

const CHILDREN: ProtoChild[] = [
  {
    id: 'c1',
    name: 'Ana Souza',
    age: '1 ano',
    guardians: [g('Juliana Souza'), g('Pedro Souza')],
    placementRoomId: null,
    ageRoomId: 'bercario',
    restriction: null,
    care: ['Alergia a amendoim'],
    attendance: [
      att('23/11 10h', 'Berçário', 'Juliana Souza', '11h52'),
      att('16/11 10h', 'Berçário', 'Pedro Souza', '11h48'),
    ],
  },
  {
    id: 'c2',
    name: 'Bento Oliveira',
    age: '3 anos',
    guardians: [g('Carla Oliveira'), g('Rafael Oliveira')],
    placementRoomId: 'bercario',
    ageRoomId: 'maternal',
    restriction: null,
    care: [],
    attendance: [att('23/11 18h', 'Berçário', 'Carla Oliveira', '19h40')],
  },
  {
    id: 'c3',
    name: 'Clara Martins',
    age: '5 anos',
    guardians: [g('Fernanda Martins'), g('Lucas Martins', false)],
    placementRoomId: null,
    ageRoomId: 'kids46',
    restriction: {
      guardian: 'Lucas Martins',
      reason: 'Decisão judicial apresentada em 12/11.',
    },
    care: [],
    attendance: [att('23/11 10h', 'Kids 4-6', 'Fernanda Martins', '11h55')],
  },
  {
    id: 'c4',
    name: 'Davi Ferreira',
    age: '8 anos',
    guardians: [g('Renata Ferreira')],
    placementRoomId: null,
    ageRoomId: 'kids710',
    restriction: null,
    care: ['Usa óculos'],
    attendance: [],
  },
  {
    id: 'c5',
    name: 'Elisa Costa',
    age: '2 anos',
    guardians: [g('Bruna Costa'), g('Thiago Costa')],
    placementRoomId: null,
    ageRoomId: 'maternal',
    restriction: null,
    care: [],
    attendance: [att('23/11 10h', 'Maternal', 'Thiago Costa', '11h50')],
  },
  {
    id: 'c6',
    name: 'Gael Ribeiro',
    age: '6 anos',
    guardians: [g('Aline Ribeiro')],
    placementRoomId: 'apoio',
    ageRoomId: 'kids46',
    restriction: null,
    care: ['Autismo: avisar antes de mudar de sala'],
    attendance: [att('23/11 10h', 'Sala de apoio', 'Aline Ribeiro', '11h40')],
  },
];

const KEY = 'prototype-kids-setup';
const saved = sessionStorage.getItem(KEY);
state = saved ? (JSON.parse(saved) as ProtoState) : seeded();

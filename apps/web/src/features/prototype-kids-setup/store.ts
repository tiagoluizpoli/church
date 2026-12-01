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
  years: number;
  birth: string;
  family: string;
  visitor?: boolean;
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
  checkinMinistries: Record<
    string,
    {
      name: string;
      wrapUp: number;
      closeMode: 'inicio' | 'fim';
      closeMin: number;
    }
  >;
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
  // Igreja Semente's real "Kids" Ministry has the Sectors "Kids" and "Maternal".
  checkinMinistries: {
    Kids: { name: 'Kids', wrapUp: 30, closeMode: 'fim', closeMin: 30 },
  },
  rooms: [
    room({
      id: 'maternal',
      name: 'Maternal',
      ageMin: 0,
      ageMax: 3,
      max: 12,
      perVolunteer: 4,
      hasPublishedShift: true,
    }),
    room({
      id: 'kids',
      name: 'Kids',
      ageMin: 4,
      ageMax: 10,
      max: 25,
      perVolunteer: 8,
      hasPublishedShift: false,
    }),
  ],
  points: [
    {
      id: 'p-03',
      name: 'Entrada do Maternal',
      roomIds: ['maternal'],
      output: 'virtual',
      archived: false,
    },
  ],
  settings: { callAfter: 2, dropWindow: 30, guardianTag: 'sem-app' },
  signupOpen: true,
  bigScreenSectorId: null,
  children: CHILDREN,
  visitors: [
    visitor({
      id: 'v1',
      guardian: 'Marcos Lima',
      phone: '(11) 98812-4410',
      children: ['Davi'],
      lastCheckin: '23/11',
      daysLeft: 23,
    }),
    visitor({
      id: 'v2',
      guardian: 'Patrícia Gomes',
      phone: '(11) 97730-1188',
      children: ['Lia', 'Theo'],
      lastCheckin: '23/11',
      daysLeft: 23,
    }),
    visitor({
      id: 'v3',
      guardian: 'Rogério Alves',
      phone: '(11) 99102-7733',
      children: ['Benício'],
      lastCheckin: '16/11',
      daysLeft: 16,
    }),
    visitor({
      id: 'v4',
      guardian: 'Simone Rocha',
      phone: '(11) 98455-0921',
      children: ['Manu'],
      lastCheckin: '09/11',
      daysLeft: 9,
    }),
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

interface RoomNameInput {
  s: ProtoState;
  id: string | null;
}

export const roomName = ({ s, id }: RoomNameInput) =>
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

interface RoomInput {
  id: string;
  name: string;
  ageMin: number | null;
  ageMax: number | null;
  max: number;
  perVolunteer: number | null;
  hasPublishedShift: boolean;
}

function room({
  id,
  name,
  ageMin,
  ageMax,
  max,
  perVolunteer,
  hasPublishedShift,
}: RoomInput): ProtoRoom {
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

interface VisitorInput {
  id: string;
  guardian: string;
  phone: string;
  children: string[];
  lastCheckin: string;
  daysLeft: number;
}

function visitor({
  id,
  guardian,
  phone,
  children,
  lastCheckin,
  daysLeft,
}: VisitorInput): ProtoVisitor {
  return { id, guardian, phone, children, lastCheckin, daysLeft };
}

interface GuardianInput {
  name: string;
  hasApp?: boolean;
}

const g = ({ name, hasApp = true }: GuardianInput): ProtoGuardian => ({
  name,
  hasApp,
});

interface AttendanceInput {
  date: string;
  room: string;
  inBy: string;
  outAt: string;
}

const att = ({ date, room, inBy, outAt }: AttendanceInput) => ({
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
    years: 1,
    birth: '14/06/2025',
    family: 'Souza',
    guardians: [g({ name: 'Juliana Souza' }), g({ name: 'Pedro Souza' })],
    placementRoomId: null,
    ageRoomId: 'maternal',
    restriction: null,
    care: ['Alergia a amendoim'],
    attendance: [
      att({
        date: '23/11 10h',
        room: 'Maternal',
        inBy: 'Juliana Souza',
        outAt: '11h52',
      }),
      att({
        date: '16/11 10h',
        room: 'Maternal',
        inBy: 'Pedro Souza',
        outAt: '11h48',
      }),
    ],
  },
  {
    id: 'c2',
    name: 'Bento Oliveira',
    age: '3 anos',
    years: 3,
    birth: '02/09/2023',
    family: 'Oliveira',
    guardians: [g({ name: 'Carla Oliveira' }), g({ name: 'Rafael Oliveira' })],
    placementRoomId: 'maternal',
    ageRoomId: 'maternal',
    restriction: null,
    care: [],
    attendance: [
      att({
        date: '23/11 18h',
        room: 'Maternal',
        inBy: 'Carla Oliveira',
        outAt: '19h40',
      }),
    ],
  },
  {
    id: 'c3',
    name: 'Clara Martins',
    age: '5 anos',
    years: 5,
    birth: '21/01/2021',
    family: 'Martins',
    guardians: [
      g({ name: 'Fernanda Martins' }),
      g({ name: 'Lucas Martins', hasApp: false }),
    ],
    placementRoomId: null,
    ageRoomId: 'kids',
    restriction: {
      guardian: 'Lucas Martins',
      reason: 'Decisão judicial apresentada em 12/11.',
    },
    care: [],
    attendance: [
      att({
        date: '23/11 10h',
        room: 'Kids',
        inBy: 'Fernanda Martins',
        outAt: '11h55',
      }),
    ],
  },
  {
    id: 'c4',
    name: 'Davi Ferreira',
    age: '8 anos',
    years: 8,
    birth: '30/04/2018',
    family: 'Ferreira',
    visitor: true,
    guardians: [g({ name: 'Renata Ferreira' })],
    placementRoomId: null,
    ageRoomId: 'kids',
    restriction: null,
    care: ['Usa óculos'],
    attendance: [],
  },
  {
    id: 'c5',
    name: 'Elisa Costa',
    age: '2 anos',
    years: 2,
    birth: '11/11/2024',
    family: 'Costa',
    guardians: [g({ name: 'Bruna Costa' }), g({ name: 'Thiago Costa' })],
    placementRoomId: null,
    ageRoomId: 'maternal',
    restriction: null,
    care: [],
    attendance: [
      att({
        date: '23/11 10h',
        room: 'Maternal',
        inBy: 'Thiago Costa',
        outAt: '11h50',
      }),
    ],
  },
  {
    id: 'c6',
    name: 'Gael Ribeiro',
    age: '6 anos',
    years: 6,
    birth: '07/03/2020',
    family: 'Ribeiro',
    guardians: [g({ name: 'Aline Ribeiro' })],
    placementRoomId: 'maternal',
    ageRoomId: 'kids',
    restriction: null,
    care: ['Autismo: avisar antes de mudar de sala'],
    attendance: [
      att({
        date: '23/11 10h',
        room: 'Maternal',
        inBy: 'Aline Ribeiro',
        outAt: '11h40',
      }),
    ],
  },
];

const KEY = 'prototype-kids-setup-v3';
const saved = sessionStorage.getItem(KEY);
state = saved ? (JSON.parse(saved) as ProtoState) : seeded();

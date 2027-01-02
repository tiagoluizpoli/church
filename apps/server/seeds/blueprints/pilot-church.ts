import { readFileSync } from 'node:fs';
import { slugFromName } from '@church/domain-rules/church-slug';
import type { ChurchDirectoryBlueprint, Person } from './directory/types';
import type { GatheringsBlueprint } from './gatherings';

const LOGO_BASE64 = readFileSync(
  new URL('./pilot-church-logo.png', import.meta.url),
).toString('base64');

/** Every seeded sign-in of this Church ends in it; a reload replaces them all. */
export const PILOT_CHURCH_EMAIL_DOMAIN = 'igreja-da-restauracao.test';

/**
 * Igreja da Restauração, the real Church the product is tried with first, as
 * its public site (ir12.com.br) describes it. The repository is public: only
 * what that site publishes about the Church goes here, never its people.
 */
export const PILOT_CHURCH: ChurchDirectoryBlueprint = {
  church: {
    name: 'Igreja da Restauração',
    slug: 'igreja-da-restauracao',
    timezone: 'America/Sao_Paulo',
    website: 'https://www.ir12.com.br',
    accentColor: '#ffc824',
    addresses: [
      {
        label: 'Templo',
        street: 'Avenida Eldorado',
        number: '183',
        bairro: 'Jardim Sabiá',
        city: 'Cotia',
        uf: 'SP',
        cep: '06716-520',
      },
    ],
    contacts: [
      {
        kind: 'phone',
        phoneType: 'landline',
        value: '+551146152212',
        description: null,
        isWhatsApp: false,
        isPublic: true,
        group: null,
      },
      {
        kind: 'phone',
        phoneType: 'mobile',
        value: '+5511947050585',
        description: null,
        isWhatsApp: true,
        isPublic: true,
        group: null,
      },
      {
        kind: 'email',
        phoneType: null,
        value: 'contato@ir12.com.br',
        description: null,
        isWhatsApp: false,
        isPublic: true,
        group: null,
      },
    ],
    socialLinks: [
      { url: 'https://www.instagram.com/restauracaoigreja/' },
      { url: 'https://www.youtube.com/channel/UCgq-pp1geyc7wktvdUlf7Sw' },
      { url: 'https://www.facebook.com/restauracaoigreja' },
    ],
    legalProfile: {
      legalName: 'Igreja da Restauração',
      cnpj: '10613110000182',
      isPublic: true,
    },
    logoSvg: `<svg xmlns="http://www.w3.org/2000/svg" width="440" height="440"><image width="440" height="440" href="data:image/png;base64,${LOGO_BASE64}"/></svg>`,
  },
  churchAdmin: {
    name: 'Administrador da Restauração',
    email: `admin@${PILOT_CHURCH_EMAIL_DOMAIN}`,
  },
  ministries: [
    {
      name: 'Projeção',
      roles: ['Operador de Projeção'],
      sectors: ['Templo'],
      schedule: [],
    },
    // The site names these, but no Roles or Sectors.
    ...['Infantil', 'Jovens', 'Casais', 'Louvor', 'Dança', 'Teatro'].map(
      (name) => ({ name, roles: [], sectors: [], schedule: [] }),
    ),
  ],
  crossMinistry: [],
};

/** The Church's real people, by Ministry name; kept out of the repository. */
export type PilotChurchPeople = Record<string, PilotChurchTeam>;

/** One Ministry's people by name, each listed once. */
export interface PilotChurchTeam {
  leaders: readonly string[];
  volunteers: readonly string[];
}

function personOf(name: string): Person {
  return {
    name,
    email: `${slugFromName(name).replaceAll('-', '.')}@${PILOT_CHURCH_EMAIL_DOMAIN}`,
  };
}

export interface PilotChurchWithPeopleInput {
  people: PilotChurchPeople;
}

/** The pilot Church with each person holding every Role of their Ministry. */
export function pilotChurchWithPeople({
  people,
}: PilotChurchWithPeopleInput): ChurchDirectoryBlueprint {
  const known = PILOT_CHURCH.ministries.map(({ name }) => name);
  const unknown = Object.keys(people).filter((name) => !known.includes(name));
  if (unknown.length > 0) {
    throw new Error(`The pilot Church has no Ministry ${unknown.join(', ')}.`);
  }
  return {
    ...PILOT_CHURCH,
    ministries: PILOT_CHURCH.ministries.map((ministry) => ({
      ...ministry,
      schedule: [
        {
          seat: { ministryLeader: true, roles: ministry.roles },
          people: (people[ministry.name]?.leaders ?? []).map(personOf),
        },
        {
          seat: { roles: ministry.roles },
          people: (people[ministry.name]?.volunteers ?? []).map(personOf),
        },
      ],
    })),
  };
}

/** The site gives start times only; the end times are assumed. */
export const PILOT_CHURCH_GATHERINGS: GatheringsBlueprint = {
  templates: [
    {
      name: 'Culto de Celebração',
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
          placeAddress: 'Templo',
        },
      ],
    },
    {
      name: 'Culto de Avivamento',
      recurrence: { kind: 'weekly', weekdays: [3] },
      blocks: [
        {
          key: 'wednesday-20:00',
          label: 'Culto 20:00',
          startTime: '20:00',
          endTime: '22:00',
          isPublic: true,
          placeAddress: 'Templo',
        },
      ],
    },
  ],
  precedences: [],
  servingRules: [],
  dynamicEvents: [],
};

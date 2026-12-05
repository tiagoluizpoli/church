// PROTOTYPE (#1308 Module and billing screens): throwaway, lives only on prototype/1308-module-billing-screens.
// Numbers follow #1305 Billing rules and #1306 Price table (provisional prices).
import {
  addCalendarDays,
  type CalendarDay,
  calendarDaysBetween,
} from '@church/time';
import type {
  Bill,
  BillLine,
  CoreModule,
  DayShift,
  DaySpan,
  DecBillInput,
  LineInput,
  MemberRange,
  ModuleState,
  PaidModule,
  PaidModuleKey,
  PastInput,
  PreviewInput,
  ProrateInput,
  Scenario,
} from '@/features/billing/billing.prototype.types';

export const RANGES: MemberRange[] = [
  { label: 'até 150', max: 150 },
  { label: '151 a 500', max: 500 },
  { label: '501 a 1.000', max: 1000 },
  { label: '1.001 a 2.000', max: 2000 },
  { label: '2.001 a 5.000', max: 5000 },
  { label: 'mais de 5.000', max: Number.POSITIVE_INFINITY },
];

export const PAID_MODULES: PaidModule[] = [
  {
    key: 'scheduling',
    name: 'Escala de voluntários',
    pitch:
      'Monte as escalas de cada ministério, com a disponibilidade de cada voluntário e trocas entre eles.',
    includes: [
      'Modelos de evento',
      'Ciclos e escalas',
      'Disponibilidade e trocas',
    ],
    prices: [50, 99, 139, 188, 267, 376],
    needsSetup: false,
  },
  {
    key: 'kids',
    name: 'Kids',
    pitch:
      'Entrada e saída seguras das crianças, com etiqueta para os pais e chamada pelo telão.',
    includes: [
      'Salas e pontos de entrada',
      'Etiquetas de segurança',
      'Chamada dos responsáveis',
    ],
    prices: [35, 69, 97, 131, 186, 262],
    needsSetup: true,
  },
];

export const CORE: CoreModule[] = [
  {
    name: 'Pessoas e ministérios',
    includes: 'Membros, convites, ministérios, funções e setores',
  },
  {
    name: 'Identidade da igreja',
    includes: 'Nome, logo, endereço e redes sociais',
  },
  {
    name: 'Faturamento',
    includes: 'Faturas, forma de pagamento e notas fiscais',
  },
];

export const NEXT_BILL = {
  month: 'Janeiro de 2027',
  issuedOn: '2027-01-01',
  dueOn: '2027-01-10',
};
const DEC_DAYS = 31;

export const rangeIndexOf = (count: number) =>
  RANGES.findIndex(({ max }) => count <= max);

export const moduleByKey = (key: PaidModuleKey) =>
  PAID_MODULES.find((module) => module.key === key) as PaidModule;

const money = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});
export const brl = (value: number) => money.format(value);

const SHORT = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];
const LONG = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];
const dayOfMonth = (iso: string) => Number(iso.slice(8, 10));
const monthIndex = (iso: string) => Number(iso.slice(5, 7)) - 1;
export const day = (iso: string) =>
  `${dayOfMonth(iso)} ${SHORT[monthIndex(iso)]}`;
export const longDay = (iso: string) =>
  `${dayOfMonth(iso)} de ${LONG[monthIndex(iso)]}`;
export const addDays = ({ day, days }: DayShift): string =>
  addCalendarDays({ day: day as CalendarDay, days });
export const daysBetween = ({ from, to }: DaySpan) =>
  calendarDaysBetween({ start: from as CalendarDay, end: to as CalendarDay });
const round2 = (value: number) => Math.round(value * 100) / 100;

/** Day-based pro-rating, day d included (#1305). Only December is in play here. */
const prorateDec = ({ price, fromIso }: ProrateInput) => {
  const from = dayOfMonth(fromIso);
  const days = DEC_DAYS - from + 1;
  return { amount: round2((price * days) / DEC_DAYS), days, from };
};

/** Lines the January Bill would carry if it were issued with today's state and count. */
export function previewLines({
  modules,
  memberCount,
}: PreviewInput): BillLine[] {
  const range = rangeIndexOf(memberCount);
  return PAID_MODULES.flatMap((module): BillLine[] => {
    const state = modules[module.key];
    const price = module.prices[range];
    const full: BillLine = {
      label: module.name,
      detail: `Janeiro · faixa ${RANGES[range].label}`,
      amount: price,
    };
    if (state.status === 'on' && state.chargeFrom) {
      const part = prorateDec({ price, fromIso: state.chargeFrom });
      return [
        {
          label: module.name,
          detail: `${part.from} a 31 de dezembro (${part.days} dias, proporcional)`,
          amount: part.amount,
        },
        full,
      ];
    }
    if (state.status === 'on') return [full];
    if (state.status === 'locked')
      return [
        {
          ...full,
          detail: `${full.detail} · sai da fatura se ainda estiver bloqueado em 1º de janeiro`,
        },
      ];
    if (
      state.status === 'trial' &&
      state.trialEndsOn &&
      state.trialEndsOn < '2026-12-31'
    ) {
      const part = prorateDec({
        price,
        fromIso: addDays({ day: state.trialEndsOn, days: 1 }),
      });
      return [
        {
          label: module.name,
          detail: `${part.from} a 31 de dezembro, depois do teste (${part.days} dias, proporcional)`,
          amount: part.amount,
        },
        full,
      ];
    }
    return [];
  });
}

export const total = (lines: BillLine[]) =>
  round2(lines.reduce((sum, { amount }) => sum + amount, 0));

const decBill = ({ status, lines, paidOn }: DecBillInput): Bill => ({
  month: 'Dezembro de 2026',
  issuedOn: '2026-12-01',
  dueOn: '2026-12-10',
  status,
  paidOn,
  lines,
});
const line = ({ key, month }: LineInput): BillLine => ({
  label: moduleByKey(key).name,
  detail: `${month} · faixa 151 a 500`,
  amount: moduleByKey(key).prices[1],
});
const past = ({ month, paidOn, keys }: PastInput): Bill => ({
  month: `${month} de 2026`,
  issuedOn: paidOn,
  dueOn: paidOn,
  status: 'paid',
  paidOn,
  lines: keys.map((key) => line({ key, month })),
});
const historyBoth = [
  past({
    month: 'Novembro',
    paidOn: '2026-11-08',
    keys: ['scheduling', 'kids'],
  }),
  past({
    month: 'Outubro',
    paidOn: '2026-10-09',
    keys: ['scheduling', 'kids'],
  }),
];
const historyOne = [
  past({ month: 'Novembro', paidOn: '2026-11-08', keys: ['scheduling'] }),
  past({ month: 'Outubro', paidOn: '2026-10-09', keys: ['scheduling'] }),
];
const both = [
  line({ key: 'scheduling', month: 'Dezembro' }),
  line({ key: 'kids', month: 'Dezembro' }),
];
const pixAuto = {
  kind: 'pix-auto',
  label: 'Pix Automático',
  detail: 'Banco do Brasil · autorizado em 12 de setembro',
} as const;
const card = {
  kind: 'card',
  label: 'Cartão Visa final 4242',
  detail: 'Validade 08/2029',
} as const;
const on: ModuleState = { status: 'on', trialUsed: true };

export const SCENARIOS: Scenario[] = [
  {
    key: 'em-dia',
    name: 'Em dia',
    today: '2026-12-15',
    memberCount: 312,
    modules: { scheduling: on, kids: { status: 'off', trialUsed: false } },
    current: decBill({
      status: 'paid',
      lines: [line({ key: 'scheduling', month: 'Dezembro' })],
      paidOn: '2026-12-08',
    }),
    history: historyOne,
    method: pixAuto,
  },
  {
    key: 'teste',
    name: 'Kids em teste',
    today: '2026-12-15',
    memberCount: 312,
    modules: {
      scheduling: on,
      kids: { status: 'trial', trialUsed: true, trialEndsOn: '2026-12-27' },
    },
    current: decBill({
      status: 'paid',
      lines: [line({ key: 'scheduling', month: 'Dezembro' })],
      paidOn: '2026-12-08',
    }),
    history: historyOne,
    method: pixAuto,
  },
  {
    key: 'desligando',
    name: 'Kids desligando',
    today: '2026-12-15',
    memberCount: 312,
    modules: { scheduling: on, kids: { status: 'ending', trialUsed: true } },
    current: decBill({ status: 'paid', lines: both, paidOn: '2026-12-09' }),
    history: historyBoth,
    method: card,
  },
  {
    key: 'atrasada',
    name: 'Fatura atrasada',
    today: '2026-12-15',
    memberCount: 312,
    modules: { scheduling: on, kids: on },
    current: decBill({ status: 'overdue', lines: both }),
    history: historyBoth,
    method: pixAuto,
    lockOn: '2026-12-25',
  },
  {
    key: 'bloqueada',
    name: 'Bloqueada',
    today: '2026-12-27',
    memberCount: 312,
    modules: {
      scheduling: { status: 'locked', trialUsed: true },
      kids: { status: 'locked', trialUsed: true },
    },
    current: decBill({ status: 'overdue', lines: both }),
    history: historyBoth,
    method: pixAuto,
    lockOn: '2026-12-25',
  },
  {
    key: 'perto-faixa',
    name: 'Perto da próxima faixa',
    today: '2026-12-15',
    memberCount: 468,
    modules: { scheduling: on, kids: on },
    current: decBill({ status: 'paid', lines: both, paidOn: '2026-12-08' }),
    history: historyBoth,
    method: pixAuto,
    rangeNotice: 'approaching',
  },
  {
    key: 'mudou-faixa',
    name: 'Mudou de faixa',
    today: '2026-12-15',
    memberCount: 512,
    modules: { scheduling: on, kids: on },
    current: decBill({ status: 'paid', lines: both, paidOn: '2026-12-08' }),
    history: historyBoth,
    method: pixAuto,
    rangeNotice: 'crossed',
  },
  {
    key: 'primeira-vez',
    name: 'Primeiro teste, sem forma de pagamento',
    today: '2026-12-15',
    memberCount: 86,
    modules: {
      scheduling: {
        status: 'trial',
        trialUsed: true,
        trialEndsOn: '2027-01-08',
      },
      kids: { status: 'off', trialUsed: false },
    },
    current: null,
    history: [],
    method: null,
  },
];

export const scenarioOf = (key: string) =>
  SCENARIOS.find((scenario) => scenario.key === key) ?? SCENARIOS[0];

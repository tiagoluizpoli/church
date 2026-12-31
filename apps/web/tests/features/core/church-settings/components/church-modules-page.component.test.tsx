import { m } from '@church/i18n/messages';
import { parseInstant, resetClock, setTestClock } from '@lunalabs/time';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GetChurchModules200 } from '@/infrastructure/api/churchAPI.schemas';
import { resolvedActiveChurchStatus } from '@/tests/setup/active-church';
import { callerCapabilitiesFixture } from '@/tests/setup/caller-capabilities';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { waitForDialogFocus } from '@/tests/setup/dialog';
import { mswServer } from '@/tests/setup/msw';
import { renderRoute } from '@/tests/setup/render-route';
import { queryClient } from '@/utils/api';

// Only one paid Module exists: the others are the tests' own, words and all.
vi.mock(
  '@/features/core/church-settings/components/module-texts',
  async (original) => {
    const actual =
      await original<
        typeof import('@/features/core/church-settings/components/module-texts')
      >();
    const invented = (name: string) => ({
      ...actual.MODULE_TEXTS.scheduling,
      name: () => name,
      on: () => 'Ligado',
      off: () => 'Desligado',
      results: [],
    });
    const MODULE_TEXTS = {
      ...actual.MODULE_TEXTS,
      second: invented('Módulo dois'),
      third: invented('Módulo três'),
    };
    return {
      ...actual,
      MODULE_TEXTS,
      isKnown: (module: string) => module in MODULE_TEXTS,
    };
  },
);
vi.mock('@/lib/auth-client', () => ({
  authClient: {
    getSession: vi
      .fn()
      .mockResolvedValue({ data: { user: { id: 'u1' }, session: {} } }),
    useSession: () => ({ data: { user: { name: 'Any Caller' } } }),
  },
}));
vi.mock('@/components/app-shell', () => ({
  AppShell: ({ children }: ChildrenProps) => children,
}));
vi.mock('@/components/theme-provider', () => ({
  ThemeProvider: ({ children }: ChildrenProps) => children,
}));
vi.mock('@/components/ui/sonner', async () => ({
  Toaster: (await import('sonner')).Toaster,
}));

type Item = GetChurchModules200['modules'][number];

const API = 'http://localhost:3000/api/v1';
const MODULES = `${API}/church-settings/modules`;
const SCHEDULING = 'Escala de voluntários';
const IN_TRIAL = {
  startedAt: '2026-12-20T12:00:00.000Z',
  lastDay: '2027-01-19',
};
const TRIAL_USED = {
  startedAt: '2026-11-01T12:00:00.000Z',
  lastDay: '2026-11-30',
};
const TURNING_OFF = {
  kind: 'requested' as const,
  requestedAt: '2026-12-21T15:00:00.000Z',
  appliesNotBefore: '2027-01-01T03:00:00.000Z',
  latestAt: '2027-01-02T03:00:00.000Z',
};
const SIZES = [
  { from: 0, upTo: 150 },
  { from: 151, upTo: 500 },
  { from: 501, upTo: null },
];

/** One Module at the prices given, one for each church size. */
const item = (
  module: string,
  prices: (number | null)[],
  given: Partial<Item> = {},
): Item => ({
  // The API names only the Modules that exist.
  module: module as Item['module'],
  isOn: true,
  locked: false,
  lockWaiting: false,
  turningOff: null,
  listPriceReais: prices[1] ?? null,
  rangePrices: SIZES.map((size, at) => ({
    ...size,
    priceReais: prices[at] ?? null,
  })),
  trial: TRIAL_USED,
  chargeableFrom: null,
  dataRetention: null,
  free: null,
  ...given,
});

let modules: Item[];
let range: Pick<GetChurchModules200, 'memberCount' | 'memberRange'>;
let caller: Parameters<typeof callerCapabilitiesFixture>[0];

const answer = (): GetChurchModules200 => ({
  ...range,
  modules,
  openCycles: [],
  terms: {
    version: '1',
    isAccepted: true,
    mayAccept: false,
    announced: null,
  },
  turnOnBlocked: false,
});

beforeEach(() => {
  setTestClock({
    instant: parseInstant({ value: '2026-12-26T12:00:00.000Z' }),
  });
  range = { memberCount: 212, memberRange: { from: 151, upTo: 500 } };
  caller = { isChurchAdmin: true, hasVolunteerMembership: true };
  modules = [item('scheduling', [50, 99, 139])];
  mswServer.use(
    http.get(`${API}/active-church/status`, () =>
      HttpResponse.json(
        resolvedActiveChurchStatus({ timezone: 'America/Sao_Paulo' }),
      ),
    ),
    http.get(`${API}/active-church/options`, () =>
      HttpResponse.json({ churches: [] }),
    ),
    http.get(`${API}/notifications`, () =>
      HttpResponse.json({ items: [], unreadCount: 0, nextCursor: null }),
    ),
    http.get(`${API}/caller-capabilities`, () =>
      HttpResponse.json(callerCapabilitiesFixture(caller)),
    ),
    http.get(`${API}/admin/setup-progress`, () =>
      HttpResponse.json({ error: 'X', message: 'x' }, { status: 500 }),
    ),
    http.get(MODULES, () => HttpResponse.json(answer())),
  );
});

afterEach(() => {
  resetClock();
  queryClient.clear();
});

const open = () => renderRoute({ initialPath: '/app/modules', queryClient });
const cell = (name = SCHEDULING) => screen.findByRole('listitem', { name });
const openDetails = async (name = SCHEDULING) => {
  await userEvent.click(
    await screen.findByRole('button', { name: `Ver ${name}` }),
  );
  await waitForDialogFocus();
  return screen.findByRole('dialog', { name });
};
const openPrices = async () => {
  await userEvent.click(
    await screen.findByRole('button', { name: 'Ver os preços de cada faixa' }),
  );
  await waitForDialogFocus();
  return screen.findByRole('dialog', {
    name: 'Preços por mês, pelo tamanho da igreja',
  });
};
/** The price table in its window as read out: one line of cells for each row. */
const priceRows = async () =>
  within(within(await openPrices()).getByRole('table'))
    .getAllByRole('row')
    .map((row) =>
      [...row.children].map(({ textContent }) =>
        textContent?.replaceAll('\u00a0', ' '),
      ),
    );

describe('the price table', () => {
  it("names the Church's own column in words, with each Module's price at each size", async () => {
    modules.push(item('second', [40, 79, 110], { isOn: false }));
    open();

    expect(await priceRows()).toEqual([
      ['Membros', 'até 150', 'Sua igreja 151 a 500', 'acima de 500'],
      [SCHEDULING, 'R$ 50', 'R$ 99', 'R$ 139'],
      ['Módulo dois Desligado', 'R$ 40', 'R$ 79', 'R$ 110'],
    ]);
    expect(
      screen.getByRole('columnheader', { name: 'Sua igreja 151 a 500' }),
    ).toBeVisible();
  });

  it('says a price that is missing, with no number and no wrong total', async () => {
    modules = [
      item('scheduling', [50, 99, null]),
      item('second', [40, 79, 110]),
    ];
    open();

    expect((await priceRows()).slice(1)).toEqual([
      [SCHEDULING, 'R$ 50', 'R$ 99', 'Sem preço'],
      ['Módulo dois', 'R$ 40', 'R$ 79', 'R$ 110'],
      ['Total por mês 2 módulos ligados', 'R$ 90', 'R$ 178', 'Sem total'],
    ]);
  });

  it('adds up what stays on, from when nothing is free, and says what the total leaves out', async () => {
    modules = [
      item('scheduling', [50, 99, 139], { trial: IN_TRIAL }),
      item('second', [40, 79, 110]),
      item('third', [30, 59, 85], { turningOff: TURNING_OFF }),
    ];
    open();

    expect((await priceRows()).at(-1)).toEqual([
      'Total por mês 2 módulos ligados, depois do período grátis',
      'R$ 90',
      'R$ 178',
      'R$ 249',
    ]);
    expect(
      screen.getByText('O total não inclui o que está desligando.', {
        exact: false,
      }),
    ).toBeVisible();
  });

  it.each<[string, Partial<Item>[], string]>([
    ['nothing is free', [{}, {}], 'Total por mês 2 módulos ligados'],
    [
      'a Courtesy ends one day',
      [
        { free: { lastDay: '2027-06-30' } },
        { free: { lastDay: '2027-06-30' } },
      ],
      'Total por mês 2 módulos ligados, depois do período grátis',
    ],
    [
      'only what is leaving is free',
      [{}, {}, { trial: IN_TRIAL, turningOff: TURNING_OFF }],
      'Total por mês 2 módulos ligados',
    ],
  ])('names the total for what it is when %s', async (_, given, label) => {
    modules = given.map((each, at) =>
      item(['scheduling', 'second', 'third'][at] ?? '', [50, 99, 139], each),
    );
    open();

    expect((await priceRows()).at(-1)).toEqual([
      label,
      'R$ 100',
      'R$ 198',
      'R$ 278',
    ]);
  });

  it.each<[string, Item]>([
    ['is locked', item('third', [30, 59, 85], { locked: true })],
    ['has a Lock waiting', item('third', [30, 59, 85], { lockWaiting: true })],
    [
      'is free with no end',
      item('third', [30, 59, 85], { free: { lastDay: null } }),
    ],
    ['has no price at any size', item('third', [null, null, null])],
    [
      'is locked and leaving',
      item('third', [30, 59, 85], { locked: true, turningOff: TURNING_OFF }),
    ],
  ])('has no total while a Module that is on %s', async (_, third) => {
    modules = [
      item('scheduling', [50, 99, 139]),
      item('second', [40, 79, 110]),
      third,
    ];
    open();

    await priceRows();
    expect(
      within(screen.getByRole('dialog')).queryByText(/^Total por mês/),
    ).toBeNull();
    expect(screen.queryByText(/O total não inclui/)).toBeNull();
  });

  it('has no total, and no word about one, with a single Module on', async () => {
    modules = [
      item('scheduling', [50, 99, 139], { trial: IN_TRIAL }),
      item('second', [40, 79, 110], { isOn: false }),
    ];
    open();

    const rows = await priceRows();
    expect(rows).toHaveLength(3);
    // The off one says so.
    expect(rows.at(-1)?.[0]).toBe('Módulo dois Desligado');
    expect(screen.queryByText(/O total não inclui/)).toBeNull();
  });

  it('on a phone shows one size, the Church’s own first, and any other on asking', async () => {
    open();
    await openPrices();

    const size = await screen.findByRole('combobox', {
      name: 'Tamanho da igreja',
    });
    expect(size).toHaveTextContent('151 a 500 membros (sua igreja)');
    const shown = () => screen.getByRole('definition');
    expect(shown()).toHaveTextContent('R$ 99');

    await userEvent.click(size);
    await userEvent.click(
      await screen.findByRole('option', { name: 'até 150 membros' }),
    );

    await waitFor(() => expect(shown()).toHaveTextContent('R$ 50'));
  });

  it('leaves out a Module with no price at any size', async () => {
    modules.push(item('second', [null, null, null], { isOn: false }));
    open();

    expect(await cell('Módulo dois')).toHaveTextContent(
      'Este módulo ainda não tem preço.',
    );
    expect(await priceRows()).toHaveLength(2);
  });
});

describe('the header chips', () => {
  const chip = (name: string) =>
    screen.findByTestId(`church-modules-stat-${name}`);

  it('say how many are on, what they cost a month and the Range', async () => {
    modules = [
      item('scheduling', [50, 99, 139], { trial: IN_TRIAL }),
      item('second', [40, 79, 110]),
      item('third', [30, 59, 85], { isOn: false }),
    ];
    open();

    expect(await chip('on')).toHaveTextContent('Módulos ligados2 de 3');
    expect(await chip('price')).toHaveTextContent(
      /Depois do período grátisR\$\s178\/mês$/,
    );
    expect(await chip('range')).toHaveTextContent('151 a 500 membros');
  });

  it('call it the price per month once nothing is free', async () => {
    modules = [item('scheduling', [50, 99, 139])];
    open();

    expect(await chip('price')).toHaveTextContent(/Total por mêsR\$\s99$/);
  });

  it('charge nothing for what is free with no end', async () => {
    modules = [
      item('scheduling', [50, 99, 139], { free: { lastDay: null } }),
      item('second', [40, 79, 110]),
    ];
    open();

    expect(await chip('price')).toHaveTextContent(/R\$\s79$/);
  });

  it('give no price while one that is on has none', async () => {
    modules = [
      item('scheduling', [50, 99, 139]),
      item('second', [null, null, null]),
    ];
    open();

    expect(await chip('on')).toHaveTextContent('2 de 2');
    expect(screen.queryByTestId('church-modules-stat-price')).toBeNull();
  });

  it('leave out of the price what is turning off', async () => {
    modules = [
      item('scheduling', [50, 99, 139], { turningOff: TURNING_OFF }),
      item('second', [40, 79, 110]),
    ];
    open();

    expect(await chip('price')).toHaveTextContent(/R\$\s79$/);
  });

  it.each<[string, Partial<Item>]>([
    ['is locked', { locked: true }],
    ['waits for its Lock', { lockWaiting: true }],
    ['is all turning off', { turningOff: TURNING_OFF }],
  ])('give no price while what is on %s', async (_, given) => {
    modules = [item('scheduling', [50, 99, 139], given)];
    open();

    expect(await chip('on')).toHaveTextContent('1 de 1');
    expect(screen.queryByTestId('church-modules-stat-price')).toBeNull();
  });
});

describe('what the page links to', () => {
  it('opens the screen of each thing every Church has', async () => {
    open();
    const included = await screen.findByRole('region', {
      name: 'Já incluído, sem custo',
    });

    expect(
      within(included)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual([
      '/app/people',
      '/app/ministries',
      '/app/cycles',
      '/app/church-identity',
      '/app/notifications',
    ]);
  });

  it('names what a Module gives in its cell, with no link while it is off', async () => {
    modules = [item('scheduling', [50, 99, 139], { isOn: false })];
    open();
    const off = await cell();

    expect(within(off).getByText('Disponibilidade')).toBeVisible();
    expect(within(off).queryAllByRole('link')).toEqual([]);
  });

  it('links what a Module gives to its screens while it is on', async () => {
    modules = [item('scheduling', [50, 99, 139])];
    open();

    expect(
      within(await cell()).getByRole('link', { name: 'Disponibilidade' }),
    ).toBeVisible();
  });
});

describe('the Range card', () => {
  it('marks where the Church stands, with nothing to press but the eye', async () => {
    open();
    const card = await screen.findByRole('region', { name: 'Faixa de preço' });

    expect(card).toHaveTextContent('Chegou a 212 membros neste mês');
    expect(
      within(card)
        .getAllByRole('listitem')
        .filter((size) => size.getAttribute('aria-current') === 'true')
        .map(({ textContent }) => textContent),
    ).toEqual(['151 a 500']);
    expect(within(card).getAllByRole('button')).toHaveLength(1);
  });

  it('is not there while no Module has a price', async () => {
    modules = [item('scheduling', [null, null, null])];
    open();

    await cell();
    expect(screen.queryByRole('region', { name: 'Faixa de preço' })).toBeNull();
  });
});

describe('what is paid today', () => {
  it.each<[string, Partial<Item>, RegExp]>([
    ['on', {}, /Ligada.*R\$\s99\/mês$/],
    [
      'on, in its Trial',
      { trial: IN_TRIAL },
      /Em teste.*Grátis até 19\/01, depois R\$\s99\/mês$/,
    ],
    [
      'on, under a Courtesy, whatever its Trial has left',
      { trial: IN_TRIAL, free: { lastDay: '2027-06-30' } },
      /Ligada.*Cortesia até 30\/06\/2027, depois R\$\s99\/mês$/,
    ],
    [
      'turning off',
      { turningOff: TURNING_OFF },
      /Desligando.*R\$\s99\/mês, funciona até 31\/12\s?Cancelar desligamento$/,
    ],
    [
      'turning off, under an open Courtesy',
      { turningOff: TURNING_OFF, free: { lastDay: null } },
      /Desligando.*Sem custo durante a cortesia, funciona até 31\/12\s?Cancelar desligamento$/,
    ],
    ['locked', { locked: true }, /Só para consulta.*R\$\s99\/mês$/],
    [
      'off, never tried',
      { isOn: false, trial: null },
      /Desligada.*30 dias grátis, depois R\$\s99\/mês$/,
    ],
    [
      'off, its Trial used',
      { isOn: false },
      /Desligada.*R\$\s99\/mês, a partir do dia em que ligar$/,
    ],
  ])('%s', async (_, given, said) => {
    modules = [item('scheduling', [50, 99, 139], given)];
    open();

    expect(await cell()).toHaveTextContent(said);
  });
});

describe('turning off with no price', () => {
  it.each<[string, Partial<Item>, string]>([
    [
      'its last day',
      { turningOff: TURNING_OFF },
      'Continua funcionando até 31/12 e depois desliga.',
    ],
    [
      'its last day, while locked',
      { turningOff: TURNING_OFF, locked: true },
      'Continua só para consulta até 31/12 e depois desliga.',
    ],
    [
      'the latest time, when an Event holds it',
      {
        turningOff: {
          ...TURNING_OFF,
          appliesNotBefore: TURNING_OFF.requestedAt,
        },
      },
      'o mais tardar em 02/01/2027 00:00, no horário da igreja',
    ],
  ])('says %s on the cell', async (_, given, said) => {
    modules = [item('scheduling', [null, null, null], given)];
    open();

    expect(await cell()).toHaveTextContent('Este módulo ainda não tem preço.');
    expect(await cell()).toHaveTextContent(said);
  });
});

describe('the details window', () => {
  it('Esc closes it, with the focus back on the eye', async () => {
    open();
    await openDetails();
    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: `Ver ${SCHEDULING}` }),
      ).toHaveFocus(),
    );
  });

  it('links the screens the person has in the menu, and names the rest', async () => {
    caller = { isChurchAdmin: true };
    open();
    const details = await openDetails();

    expect(
      within(details).getByRole('link', { name: 'Escalas' }),
    ).toHaveAttribute('href', '/app/schedules');
    expect(within(details).getAllByRole('link')).toHaveLength(1);
    expect(details).toHaveTextContent(
      'Cada voluntário informa quando pode servir.',
    );
  });

  it('links no screen of a Module that is off', async () => {
    modules = [item('scheduling', [50, 99, 139], { isOn: false })];
    open();
    const details = await openDetails();

    expect(within(details).queryByRole('link')).toBeNull();
    expect(details).toHaveTextContent('Minha escala');
  });

  it.each<[string, () => void, string | null]>([
    [
      'the next size',
      () => {},
      'Se a igreja passar de 500 membros: R$ 139/mês',
    ],
    [
      'nothing with no price there',
      () => {
        modules = [item('scheduling', [50, 99, null])];
      },
      null,
    ],
    [
      'nothing at the last size',
      () => {
        range = { memberCount: 900, memberRange: { from: 501, upTo: null } };
      },
      null,
    ],
  ])('says what growing costs: %s', async (_, given, said) => {
    given();
    open();
    const details = await openDetails();

    if (said) expect(details).toHaveTextContent(said);
    else expect(details).not.toHaveTextContent('Se a igreja passar');
  });
});

describe('several Modules', () => {
  it('each has its own switch, words and details', async () => {
    modules = [
      item('scheduling', [50, 99, 139]),
      item('second', [40, 79, 110], { isOn: false, trial: null }),
      item('third', [30, 59, 85]),
    ];
    open();

    expect(await cell('Módulo dois')).toHaveTextContent('Desligado');
    expect(screen.getAllByRole('switch')).toHaveLength(3);
    expect(await openDetails('Módulo três')).toHaveTextContent('R$ 59/mês');
  });

  it('a saved change says so while another Module waits to turn off', async () => {
    modules = [
      item('scheduling', [50, 99, 139], { turningOff: TURNING_OFF }),
      item('second', [40, 79, 110], { isOn: false }),
    ];
    mswServer.use(
      http.patch(MODULES, () => {
        modules = modules.map((each) =>
          each.turningOff ? each : { ...each, isOn: true },
        );
        return HttpResponse.json(answer());
      }),
    );
    open();
    await userEvent.click(
      await screen.findByRole('switch', { name: 'Módulo dois' }),
    );
    await waitForDialogFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Ligar' }));

    expect(
      await screen.findByText(m.church_modules_saved_toast()),
    ).toBeVisible();
  });
});

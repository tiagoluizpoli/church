import { m } from '@church/i18n/messages';
import { overwriteGetLocale } from '@church/i18n/runtime';
import { parseInstant, resetClock, setTestClock } from '@lunalabs/time';
import { focusManager } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  GetBilling200,
  GetBillingProfile200,
  GetChurchModules200,
  GetSetupProgress200,
  PreviewNextBill200,
  PreviewNextBillBody,
  UpdateChurchModulesBody,
} from '@/infrastructure/api/churchAPI.schemas';
import { resolvedActiveChurchStatus } from '@/tests/setup/active-church';
import { callerCapabilitiesFixture } from '@/tests/setup/caller-capabilities';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { waitForDialogFocus } from '@/tests/setup/dialog';
import { mswServer } from '@/tests/setup/msw';
import { renderRoute } from '@/tests/setup/render-route';
import { queryClient } from '@/utils/api';

// The fixtures are dated: pin now() before them, whatever day the suite runs.
beforeEach(() => {
  setTestClock({
    instant: parseInstant({ value: '2026-12-26T12:00:00.000Z' }),
  });
});

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    getSession: vi
      .fn()
      .mockResolvedValue({ data: { user: { id: 'u1' }, session: {} } }),
    useSession: () => ({ data: { user: { name: 'Any Caller' } } }),
  },
}));
// The shell's banner slot stays: Módulos's own alert gives way to it.
vi.mock('@/components/app-shell', () => ({
  AppShell: ({ children, notice }: ChildrenProps & { notice?: ReactNode }) => (
    <>
      {notice}
      {children}
    </>
  ),
}));
vi.mock('@/components/theme-provider', () => ({
  ThemeProvider: ({ children }: ChildrenProps) => children,
}));
vi.mock('@/components/ui/sonner', async () => ({
  Toaster: (await import('sonner')).Toaster,
}));

const API = 'http://localhost:3000/api/v1';
const MODULES = `${API}/church-settings/modules`;
const MINUTE_MS = 60_000;
/** Held by a running block alone, as during the Trial. */
const WAITING = {
  kind: 'requested' as const,
  requestedAt: '2026-12-19T22:00:00.000Z',
  appliesNotBefore: '2026-12-19T22:00:00.000Z',
  latestAt: '2026-12-20T22:00:00.000Z',
};
const OPEN_CYCLES = [
  { name: 'Dezembro 2026', endDate: '2026-12-31' },
  { name: 'Novembro 2026', endDate: '2026-11-30' },
];
const NAME = 'Escala de voluntários';
const CHURCH_OPTIONS_KEY = ['active-church', 'options'];

type Stored = Omit<
  GetChurchModules200['modules'][number],
  'module' | 'rangePrices'
>;

/** The server: one Church's stored state, and what each change does to it. */
let stored: Stored;
/** The Church's member count and Member Range. */
let range: Pick<GetChurchModules200, 'memberCount' | 'memberRange'>;
let openCycles: GetChurchModules200['openCycles'];
/** The Terms in effect, as the caller reads them. */
let terms: GetChurchModules200['terms'];
/** A time block is running: a turn-off waits. */
let running: boolean;
let caller: Parameters<typeof callerCapabilitiesFixture>[0];
let saved: UpdateChurchModulesBody[];
let reads: number;
let cancels: number;
/** The next-Bill previews asked, each with its changes. */
let previews: PreviewNextBillBody[];
/** What the person's menu and pages go by: whether their last access read had Scheduling on. */
let accessHasScheduling: boolean | undefined;

/** January's Bill: Scheduling's full line, or none once it turns off. */
const JANUARY_LINE = {
  module: 'scheduling',
  kind: 'full',
  days: 31,
  unitPriceReais: 99,
  amountCentavos: 9900,
} as const;
/** The rest of December, for a Module turned on again after its Trial. */
const DECEMBER_REST = {
  ...JANUARY_LINE,
  kind: 'pro-rated',
  days: 13,
  amountCentavos: 4150,
} as const;

const billFor = ({ changes }: PreviewNextBillBody): PreviewNextBill200 => {
  const wanted = changes[0]?.isOn ?? stored.isOn;
  const lines = !wanted
    ? []
    : stored.isOn
      ? [JANUARY_LINE]
      : [DECEMBER_REST, JANUARY_LINE];
  return {
    issuedOn: '2027-01-01',
    dueOn: '2027-01-10',
    ...range,
    lines,
    notes: [],
    runningTrials: [],
    turningOff: [],
    listPrices: [],
    totalCentavos: lines.reduce((sum, line) => sum + line.amountCentavos, 0),
  };
};

/** A Bill is overdue: no Module turns on until it is paid. */
let turnOnBlocked: boolean;
/** The Church's Bills, as Faturamento reads them. */
let billing: GetBilling200;
let standingReads: number;

const NO_BILLS: GetBilling200 = {
  currentBill: null,
  billCounts: { open: 0, overdue: 0 },
  paymentMethod: 'pix-or-boleto-monthly',
  pixAutomatic: null,
  alerts: [],
  isBillingOff: false,
  showsServiceInvoices: false,
  courtesy: null,
};
/** December's Bill, in one standing, with the count that goes with it. */
const billed = (
  standing: NonNullable<GetBilling200['currentBill']>['standing'],
  kind: 'full' | 'pro-rated' = 'full',
): GetBilling200 => ({
  ...NO_BILLS,
  currentBill: {
    id: 'b111ca00-0000-4000-8000-000000008012',
    month: '2026-12-01',
    issuedAt: '2026-12-01T03:00:00.000Z',
    dueOn: '2026-12-10',
    totalCentavos: 9900,
    standing,
    paidOn: standing === 'paid' ? '2026-12-08' : null,
    paidWith: null,
    forgivenReason: null,
    canPay: standing === 'open',
    canOpenReceipt: false,
    serviceInvoice: null,
    lines: [
      {
        ...JANUARY_LINE,
        kind,
        firstDay: '2026-12-01',
        lastDay: '2026-12-31',
      },
    ],
  },
  billCounts: {
    open: standing === 'open' || standing === 'no-payer' ? 1 : 0,
    overdue: standing === 'overdue' ? 1 : 0,
  },
});

/** The launch prices, with the Church's own Range at `listPriceReais`. */
const rangePrices = () =>
  [
    { from: 0, upTo: 150, priceReais: 50 },
    { from: 151, upTo: 500, priceReais: 99 },
    { from: 501, upTo: 1000, priceReais: 139 },
    { from: 1001, upTo: 2000, priceReais: 188 },
    { from: 2001, upTo: 5000, priceReais: 267 },
    { from: 5001, upTo: null, priceReais: 376 },
  ].map((each) =>
    // A Module with no price at all has none at any Range.
    each.from === range.memberRange.from || stored.listPriceReais === null
      ? { ...each, priceReais: stored.listPriceReais }
      : each,
  );

const answer = (): GetChurchModules200 => ({
  ...range,
  modules: [{ module: 'scheduling', ...stored, rangePrices: rangePrices() }],
  openCycles,
  terms,
  turnOnBlocked,
});

/** The Billing Profile as `getBillingProfile` answers; saved unless a test says. */
const SAVED_PROFILE: GetBillingProfile200 = {
  saved: true,
  paidModuleOn: true,
  courtesyHidesAlert: false,
  savedAt: '2026-12-20T13:00:00.000Z',
  legalName: 'Igreja Semente',
  documentType: 'cnpj',
  document: '11222333000181',
  email: 'tesouraria@semente.test',
  address: {
    street: 'Avenida Brasil',
    number: 's/n',
    complement: null,
    bairro: 'Jardim',
    city: 'Campinas',
    uf: 'SP',
    cep: '13020000',
  },
};
let billingProfile: GetBillingProfile200;
/** What Início's setup steps read: a Church that opened a Cycle unless a test says. */
let setupProgress: GetSetupProgress200;
let setupReads: number;
let profileReads: number;

beforeEach(() => {
  billingProfile = SAVED_PROFILE;
  profileReads = 0;
  setupProgress = {
    churchId: '00000000-0000-4000-8000-000000000001',
    hasMinistry: true,
    hasMinistryWithSectorsAndRoles: true,
    hasInvitedLeader: true,
    hasEventTemplate: true,
    hasEverOpenedCycle: true,
    hasPaidModuleOn: true,
  };
  setupReads = 0;
  stored = {
    isOn: true,
    locked: false,
    lockWaiting: false,
    turningOff: null,
    listPriceReais: 99,
    trial: null,
    chargeableFrom: null,
    dataRetention: {
      periodMonths: 12,
      deletionOn: null,
      toldDeletionOn: null,
      deletedOn: null,
    },
    free: null,
  };
  range = { memberCount: 212, memberRange: { from: 151, upTo: 500 } };
  openCycles = OPEN_CYCLES;
  terms = {
    version: '1',
    isAccepted: true,
    mayAccept: false,
    announced: null,
  };
  running = false;
  caller = { isChurchAdmin: true, hasVolunteerMembership: true };
  saved = [];
  reads = 0;
  cancels = 0;
  previews = [];
  turnOnBlocked = false;
  billing = NO_BILLS;
  standingReads = 0;
  accessHasScheduling = undefined;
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
    http.get(`${API}/caller-capabilities`, () => {
      accessHasScheduling = stored.isOn;
      return HttpResponse.json(
        callerCapabilitiesFixture({ ...caller, schedulingOff: !stored.isOn }),
      );
    }),
    http.get(MODULES, () => {
      reads += 1;
      return HttpResponse.json(answer());
    }),
    http.patch(MODULES, async ({ request }) => {
      const body = (await request.json()) as UpdateChurchModulesBody;
      saved.push(body);
      const isOn = body.changes[0]?.isOn;
      const accepts =
        terms?.mayAccept && body.acceptedTermsVersion === terms.version;
      if (isOn && !stored.isOn && terms && !terms.isAccepted && !accepts) {
        return HttpResponse.json(
          { error: 'TERMS_NOT_ACCEPTED', message: 'do servidor' },
          { status: 409 },
        );
      }
      if (accepts && terms) terms = { ...terms, isAccepted: true };
      if (isOn && stored.listPriceReais === null) {
        return HttpResponse.json(
          { error: 'MODULE_PRICE_MISSING', message: 'do servidor' },
          { status: 409 },
        );
      }
      if (isOn) stored.isOn = true;
      else if (running) stored.turningOff ??= WAITING;
      else stored.isOn = false;
      return HttpResponse.json(answer());
    }),
    http.get(`${API}/billing`, () => HttpResponse.json(billing)),
    http.get(`${API}/billing/standing`, () => {
      standingReads += 1;
      return HttpResponse.json({
        overdueBills: turnOnBlocked
          ? [
              {
                billId: 'b1',
                month: '2026-11-01',
                amountCentavos: 9900,
                dueOn: '2026-11-10',
                daysLate: 8,
                firstNoticeOn: '2026-11-15',
                reminderOn: '2026-11-17',
                lastNoticeOn: '2026-11-22',
                lockOn: '2026-11-25',
              },
            ]
          : [],
        nothingToLock: false,
        lockedModulesOffOn: turnOnBlocked ? '2026-12-01' : null,
      });
    }),
    http.get(`${API}/admin/setup-progress`, () => {
      setupReads += 1;
      return HttpResponse.json(setupProgress);
    }),
    http.get(`${API}/billing/profile`, () => {
      profileReads += 1;
      return HttpResponse.json(billingProfile);
    }),
    http.post(`${MODULES}/next-bill`, async ({ request }) => {
      const body = (await request.json()) as PreviewNextBillBody;
      previews.push(body);
      return HttpResponse.json(billFor(body));
    }),
    http.delete(`${MODULES}/scheduling/turn-off`, () => {
      cancels += 1;
      if (!stored.turningOff) {
        return HttpResponse.json(
          { error: 'MODULE_TURN_OFF_NOT_PENDING', message: 'do servidor' },
          { status: 409 },
        );
      }
      stored.turningOff = null;
      return new HttpResponse(null, { status: 204 });
    }),
  );
});

afterEach(() => {
  overwriteGetLocale(() => 'pt-BR');
  resetClock();
  queryClient.clear();
  focusManager.setFocused(undefined);
  vi.useRealTimers();
});

const open = () => renderRoute({ initialPath: '/app/modules', queryClient });
const theSwitch = () => screen.findByRole('switch', { name: NAME });
const button = (name: string) => screen.getByRole('button', { name });
const flip = async () => userEvent.click(await theSwitch());
const returnToTab = () => {
  act(() => focusManager.setFocused(false));
  act(() => focusManager.setFocused(true));
};
const TURN_ON = 'Ligar';
const TURN_OFF = 'Desligar';
/** The confirm window a switch opens. */
const theWindow = () =>
  screen.findByRole('dialog', {
    name: /^(Ligar|Desligar) a Escala de voluntários\?$|^Turn (on|off) Volunteer Scheduling\?$/,
  });
const noWindow = () =>
  waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
/** Uses the switch, and gives the window it opens. */
const ask = async () => {
  await flip();
  await waitForDialogFocus();
  return theWindow();
};
/** Confirms once the window lets it: the amounts may still be asked for. */
const confirm = async (name: string) => {
  await waitFor(() =>
    expect(button(name)).toHaveAttribute('aria-disabled', 'false'),
  );
  await userEvent.click(button(name));
};
/** The window with the rest of a Module, which its eye opens. */
const openDetails = async (name = NAME) => {
  await userEvent.click(
    await screen.findByRole('button', {
      name: m.row_actions_view_label({ name }),
    }),
  );
  await waitForDialogFocus();
  return screen.findByRole('dialog', { name });
};
/** The window with every price, which the Range's eye opens. */
const openPrices = async () => {
  await userEvent.click(
    await screen.findByRole('button', { name: m.church_modules_range_view() }),
  );
  await waitForDialogFocus();
  return screen.findByRole('dialog', { name: m.church_modules_prices_title() });
};
/** Asks to cancel a turn-off that waits, on the Module's cell. */
const cancelTurnOff = async () =>
  userEvent.click(
    within(await screen.findByRole('listitem', { name: NAME })).getByRole(
      'button',
      { name: 'Cancelar desligamento' },
    ),
  );
/** The one switch behind an open window, which hides it and its name. */
const switchBehind = () => screen.getByRole('switch', { hidden: true });
const OWNER = { isChurchAdmin: true, seesBills: true };

describe('who opens Módulos', () => {
  it.each([
    ['a Church Member', {}],
    ['a Volunteer', { hasVolunteerMembership: true }],
    ['a Ministry leader', { ledMinistries: 1 }],
  ])('tells %s they have no access, and asks for nothing', async (_, who) => {
    caller = who;
    open();

    expect(await screen.findByText(m.shell_no_access())).toBeVisible();
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: m.shell_no_access_title(),
      }),
    ).toBeVisible();
    expect(
      screen.getByRole('link', { name: m.shell_error_go_home() }),
    ).toHaveAttribute('href', '/app');
    expect(screen.queryByRole('switch')).toBeNull();
    expect(reads).toBe(0);
  });

  it('shows an Admin the paid Modules with the Range that prices them, and what costs nothing', async () => {
    open();

    expect(await theSwitch()).toBeChecked();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Módulos' }),
    ).toHaveFocus();
    const paid = screen.getByRole('region', { name: 'Módulos pagos' });
    expect(within(paid).getByText('R$ 99/mês')).toBeVisible();
    expect(
      screen.getByRole('region', { name: 'Faixa de preço' }),
    ).toHaveTextContent('Preços da sua igreja, na faixa de 151 a 500 membros.');
    expect(
      screen.getByRole('region', { name: 'Já incluído, sem custo' }),
    ).toHaveTextContent('Eventos e ciclos');
    // The next Bill and its chip are Faturamento's.
    expect(screen.queryByRole('region', { name: 'Próxima fatura' })).toBeNull();
    expect(screen.queryByTestId(/-chip$/)).toBeNull();
  });

  it.each([
    [
      'pt-BR',
      'Preços da sua igreja, na faixa de 151 a 500 membros.',
      'Vale o maior número de membros do mês: 212 até agora. Esse número só baixa no dia 1º.',
    ],
    [
      'en',
      "Your church's prices, in the range of 151 to 500 members.",
      "What counts is the month's highest number of members: 212 so far. That number only goes down on the 1st.",
    ],
  ] as const)('says what sets the prices, the count once, and over the table what counts, in %s (#2007)', async (locale, reason, note) => {
    overwriteGetLocale(() => locale);
    open();

    expect(await screen.findByText(reason)).toBeVisible();
    expect(document.body.textContent?.split('212')).toHaveLength(2);
    expect(await openPrices()).toHaveTextContent(note);
  });

  it.each([
    [
      { memberCount: 1, memberRange: { from: 0, upTo: 150 } },
      'Preços da sua igreja, na faixa até 150 membros.',
      'Chegou a 1 membro neste mês',
    ],
    [
      { memberCount: 1200, memberRange: { from: 1001, upTo: 2000 } },
      'Preços da sua igreja, na faixa de 1.001 a 2.000 membros.',
      'Chegou a 1.200 membros neste mês',
    ],
    [
      { memberCount: 5001, memberRange: { from: 5001, upTo: null } },
      'Preços da sua igreja, na faixa acima de 5.000 membros.',
      'Chegou a 5.001 membros neste mês',
    ],
  ])('names the Range of %o', async (given, reason, count) => {
    range = given;
    open();

    expect(await screen.findByText(reason)).toBeVisible();
    expect(screen.getByText(count)).toBeVisible();
  });

  it('leads who sees the bills to Faturamento', async () => {
    caller = OWNER;
    open();

    expect(
      await screen.findByRole('link', {
        name: 'Ver faturas',
      }),
    ).toHaveAttribute('href', '/app/billing');
    expect(
      screen.queryByText(m.church_modules_bills_with(), { exact: false }),
    ).toBeNull();
  });

  it('tells an Admin without bills who takes care of them, with no link', async () => {
    open();

    expect(
      await screen.findByText(
        'As faturas ficam com o Responsável e quem tem o perfil Financeiro.',
      ),
    ).toBeVisible();
    expect(screen.queryByRole('link', { name: /fatura/i })).toBeNull();
  });

  it('offers to try again when the Modules cannot be read', async () => {
    let failing = true;
    mswServer.use(
      http.get(MODULES, () =>
        failing
          ? HttpResponse.json({ error: 'BOOM', message: 'x' }, { status: 422 })
          : HttpResponse.json(answer()),
      ),
    );
    open();
    await screen.findByText('Não foi possível carregar os módulos.');
    failing = false;
    await userEvent.click(button(m.common_retry()));

    expect(await theSwitch()).toBeChecked();
  });
});

describe('the Terms of Use, before the Church accepted them', () => {
  const ALERT = 'Os Termos de uso ainda não foram aceitos';
  const ACCEPT = 'Li e aceito os Termos de uso (versão 1)';
  const OWNER_NEEDED =
    'O Responsável precisa aceitar os Termos de uso antes de ligar um módulo pago.';

  beforeEach(() => {
    stored = { ...stored, isOn: false };
    terms = {
      version: '1',
      isAccepted: false,
      mayAccept: true,
      announced: null,
    };
  });

  it('keeps an alert on the page while they are not accepted, with a link to them', async () => {
    open();
    await theSwitch();

    const alert = screen.getByRole('status', { name: ALERT });
    expect(alert).toBeVisible();
    expect(
      within(alert).getByRole('link', { name: /Termos de uso/ }),
    ).toHaveAttribute('href', '/terms/1');
  });

  it.each([
    [true, 1],
    [false, 0],
  ])('says that Modules already on go on only while one is (%s)', async (isOn, times) => {
    stored = { ...stored, isOn };
    open();
    await theSwitch();

    expect(
      screen.queryAllByText(m.church_modules_terms_kept(), { exact: false }),
    ).toHaveLength(times);
  });

  it('asks the Owner to tick the acceptance before Confirm turns a paid Module on, and sends it', async () => {
    open();
    const asked = await ask();

    const accept = within(asked).getByRole('checkbox', { name: ACCEPT });
    expect(accept).not.toBeChecked();
    expect(
      within(asked).getByRole('link', { name: /Termos de uso/ }),
    ).toHaveAttribute('href', '/terms/1');
    expect(button(TURN_ON)).toHaveAttribute('aria-disabled', 'true');
    expect(button(TURN_ON)).toHaveAccessibleDescription(ACCEPT);
    await userEvent.click(button(TURN_ON));
    expect(saved).toEqual([]);

    await userEvent.click(accept);
    expect(button(TURN_ON)).toHaveAttribute('aria-disabled', 'false');
    await userEvent.click(button(TURN_ON));

    await waitFor(() =>
      expect(saved).toEqual([
        {
          changes: [{ module: 'scheduling', isOn: true }],
          acceptedTermsVersion: '1',
        },
      ]),
    );
    expect(await theSwitch()).toBeChecked();
    await waitFor(() =>
      expect(screen.queryByRole('status', { name: ALERT })).toBeNull(),
    );
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('asks for the tick again each time the window opens', async () => {
    open();
    const first = await ask();
    await userEvent.click(within(first).getByRole('checkbox'));
    await userEvent.click(button('Cancelar'));
    await noWindow();

    const second = await ask();
    expect(within(second).getByRole('checkbox')).not.toBeChecked();
    expect(button(TURN_ON)).toHaveAttribute('aria-disabled', 'true');
  });

  it('tells an Admin the Owner must accept them, and Confirm turns nothing on', async () => {
    terms = {
      version: '1',
      isAccepted: false,
      mayAccept: false,
      announced: null,
    };
    open();
    const asked = await ask();

    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(asked.textContent?.split(OWNER_NEEDED)).toHaveLength(2);
    expect(button(TURN_ON)).toHaveAccessibleDescription(OWNER_NEEDED);
    expect(button(TURN_ON)).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(button(TURN_ON));
    expect(saved).toEqual([]);
  });

  it('asks nothing to turn off a Module already on', async () => {
    stored = { ...stored, isOn: true };
    open();
    await ask();

    expect(screen.queryByRole('checkbox')).toBeNull();
    await userEvent.click(button(TURN_OFF));
    await waitFor(() =>
      expect(saved).toEqual([
        { changes: [{ module: 'scheduling', isOn: false }] },
      ]),
    );
  });

  it('shows nothing about them once accepted', async () => {
    terms = {
      version: '1',
      isAccepted: true,
      mayAccept: true,
      announced: null,
    };
    open();
    await theSwitch();
    expect(screen.queryByRole('status', { name: ALERT })).toBeNull();
    await ask();

    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(button(TURN_ON)).toHaveAttribute('aria-disabled', 'false');
  });
});

describe('a newer Terms version, announced', () => {
  const ALERT = 'Os Termos de uso ainda não foram aceitos';
  const ACCEPT = 'Li e aceito os Termos de uso (versão 1)';
  const ANNOUNCED =
    'Uma nova versão dos Termos de uso (versão 2) vale a partir de 20/01/2027.';
  /** 00:00 on 20/01 in São Paulo. */
  const ANNOUNCED_VERSION = {
    version: '2',
    effectiveFrom: '2027-01-20T03:00:00.000Z',
  };

  const announcedLine = () => screen.queryByText(ANNOUNCED, { exact: false });

  beforeEach(() => {
    stored = { ...stored, isOn: false };
    terms = {
      version: '1',
      isAccepted: false,
      mayAccept: true,
      announced: ANNOUNCED_VERSION,
    };
  });

  it('names it and the day it takes effect, with a link to its text, beside the alert for the current one', async () => {
    open();
    await theSwitch();

    expect(screen.getByRole('status', { name: ALERT })).toBeVisible();
    const line = announcedLine();
    expect(line).toBeVisible();
    expect(
      within(line?.closest('p') as HTMLElement).getByRole('link', {
        name: /Termos de uso/,
      }),
    ).toHaveAttribute('href', '/terms/2');
  });

  it('keeps the line once the current version is accepted, until the new one takes effect', async () => {
    open();
    await ask();
    await userEvent.click(screen.getByRole('checkbox', { name: ACCEPT }));
    await userEvent.click(button(TURN_ON));

    await waitFor(() =>
      expect(screen.queryByRole('status', { name: ALERT })).toBeNull(),
    );
    expect(announcedLine()).toBeVisible();
  });

  it('shows the alert, and no line, once it is the version in effect and not accepted', async () => {
    terms = {
      version: '2',
      isAccepted: false,
      mayAccept: true,
      announced: null,
    };
    open();
    await theSwitch();

    expect(screen.getByRole('status', { name: ALERT })).toBeVisible();
    expect(announcedLine()).toBeNull();
  });

  it('shows neither once the version in effect is accepted and none is announced', async () => {
    terms = {
      version: '2',
      isAccepted: true,
      mayAccept: true,
      announced: null,
    };
    open();
    await theSwitch();

    expect(screen.queryByRole('status', { name: ALERT })).toBeNull();
    expect(announcedLine()).toBeNull();
  });
});

describe('a Module with no price in effect', () => {
  beforeEach(() => {
    stored = { ...stored, isOn: false, listPriceReais: null };
  });

  it('says so, and its switch is disabled and turns nothing on', async () => {
    open();
    expect(await theSwitch()).toHaveAttribute('aria-readonly', 'true');
    await flip();

    expect(await theSwitch()).not.toBeChecked();
    expect(screen.getByText('Este módulo ainda não tem preço.')).toBeVisible();
    expect(screen.queryByText('R$', { exact: false })).toBeNull();
    // No table of nothing.
    expect(
      screen.queryByRole('button', { name: m.church_modules_range_view() }),
    ).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(saved).toEqual([]);
  });

  it.each([
    ['an Admin', { isChurchAdmin: true }],
    ['who sees bills', OWNER],
  ])('can still be turned off by %s while on, with no amount to show', async (_, who) => {
    caller = who;
    stored = { ...stored, isOn: true, listPriceReais: null };
    open();
    const asked = await ask();
    expect(asked).not.toHaveTextContent('R$');
    expect(previews).toEqual([]);
    await confirm(TURN_OFF);

    await waitFor(() =>
      expect(saved).toEqual([
        { changes: [{ module: 'scheduling', isOn: false }] },
      ]),
    );
  });

  it('drops a turn-on whose price went away before the save, and says so', async () => {
    stored = { ...stored, isOn: false, listPriceReais: 99 };
    open();
    const asked = await ask();
    stored.listPriceReais = null;
    await userEvent.click(button(TURN_ON));

    expect(
      await within(asked).findByText('Este módulo ainda não tem preço.'),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: TURN_ON })).toBeNull();
    await userEvent.click(
      within(asked).getAllByRole('button', { name: 'Fechar' })[0],
    );
    await noWindow();
    expect(await theSwitch()).not.toBeChecked();
  });
});

describe("the confirm window and the Module's Trial", () => {
  /** 23:30 on 21/12 in São Paulo, already 22/12 in UTC. */
  const NIGHT = '2026-12-22T02:30:00.000Z';
  const trialTo = (lastDay: string) => ({
    trial: { startedAt: '2026-12-01T12:00:00.000Z', lastDay },
    chargeableFrom: '2027-01-20',
  });

  beforeEach(() => {
    setTestClock({ instant: parseInstant({ value: NIGHT }) });
  });

  it("on, never tried: 30 free days to the Church's day 29 days on, then the price", async () => {
    stored = { ...stored, isOn: false };
    open();

    expect(await ask()).toHaveTextContent(
      '30 dias grátis, até 19/01. Depois, R$ 99/mês.',
    );
  });

  it('on again inside its Trial: free to its last day', async () => {
    stored = { ...stored, isOn: false, ...trialTo('2027-01-19') };
    open();

    const asked = await ask();
    expect(asked).toHaveTextContent(
      'Volta no período de teste: grátis até 19/01.',
    );
    expect(asked).not.toHaveTextContent('30 dias grátis');
  });

  it('on again on its last day is still inside it', async () => {
    stored = { ...stored, isOn: false, ...trialTo('2026-12-21') };
    open();

    expect(await ask()).toHaveTextContent(
      'Volta no período de teste: grátis até 21/12.',
    );
  });

  it('on again after its Trial: charged from now, pro-rated', async () => {
    stored = { ...stored, isOn: false, ...trialTo('2026-12-20') };
    open();

    const asked = await ask();
    expect(asked).toHaveTextContent(
      'Passa a ser cobrado a R$ 99/mês. Deste mês, a igreja paga só os dias que faltam.',
    );
    expect(asked).not.toHaveTextContent('grátis');
    // An Admin sees list prices only, never the Church's own money.
    expect(asked).not.toHaveTextContent('R$ 41,50');
  });

  it('on again after its Trial: who sees bills reads the pro-rated amount too', async () => {
    caller = OWNER;
    stored = { ...stored, isOn: false, ...trialTo('2026-12-20') };
    open();

    const asked = await ask();
    await waitFor(() =>
      expect(asked).toHaveTextContent(
        'Passa a ser cobrado a R$ 99/mês. Deste mês, a igreja paga só os dias que faltam: R$ 41,50.',
      ),
    );
  });

  it('off inside its Trial: at once, and the Trial keeps counting', async () => {
    stored = { ...stored, ...trialTo('2027-01-19') };
    open();

    const asked = await ask();
    expect(asked).toHaveTextContent(
      'Desliga agora ou, se houver um evento acontecendo, quando ele terminar. O período de teste continua contando até 19/01, mesmo com o módulo desligado.',
    );
    expect(asked).toHaveTextContent(
      'Os dados da escala ficam guardados por 12 meses e depois são apagados. Ao ligar antes disso, volta tudo.',
    );
  });

  it('off on the last day of its Trial: says so, with no day still to count', async () => {
    stored = { ...stored, ...trialTo('2026-12-21') };
    open();

    const asked = await ask();
    expect(asked).toHaveTextContent(
      'Desliga agora ou, se houver um evento acontecendo, quando ele terminar. Hoje é o último dia do período de teste.',
    );
    expect(asked).not.toHaveTextContent('continua contando');
  });

  it.each([
    [
      '2027-06-30',
      'Desliga agora ou, se houver um evento acontecendo, quando ele terminar. A cortesia da igreja vale até 30/06/2027, mesmo com o módulo desligado.',
    ],
    [
      null,
      'Desliga agora ou, se houver um evento acontecendo, quando ele terminar. A cortesia da igreja continua, mesmo com o módulo desligado.',
    ],
  ])('off inside its Trial under a Courtesy to %s: speaks of the Courtesy', async (courtesyDay, said) => {
    stored = {
      ...stored,
      ...trialTo('2027-01-19'),
      free: { lastDay: courtesyDay },
    };
    open();

    const asked = await ask();
    expect(asked).toHaveTextContent(said);
    expect(asked).not.toHaveTextContent('período de teste');
  });

  it('off inside its Trial while locked: the Trial still counts, with nothing about turning on', async () => {
    stored = { ...stored, ...trialTo('2027-01-19'), locked: true };
    open();

    expect(await ask()).toHaveTextContent(
      'O período de teste continua contando até 19/01, mesmo com o módulo desligado.',
    );
  });

  it('off after its Trial: it keeps working to the end of the paid month', async () => {
    caller = OWNER;
    billing = billed('paid');
    stored = { ...stored, ...trialTo('2026-12-20') };
    open();

    const asked = await ask();
    await waitFor(() =>
      expect(asked).toHaveTextContent(
        'Continua funcionando até 31/12 e desliga no fim do mês pago. Sem reembolso.',
      ),
    );
    expect(asked).not.toHaveTextContent('Desligar não cancela');
    expect(asked).not.toHaveTextContent('Desliga agora');
    expect(asked).not.toHaveTextContent('teste');
  });

  it.each<[string, () => void, string]>([
    [
      'in its Trial',
      () => {
        stored = { ...stored, ...trialTo('2027-01-19') };
      },
      '%s O período de teste continua contando até 19/01, mesmo com o módulo desligado.',
    ],
    ['with no Trial', () => {}, '%s'],
    [
      'past its Trial',
      () => {
        stored = { ...stored, ...trialTo('2026-12-20') };
      },
      'Continua funcionando até 31/12 e desliga no fim do mês.',
    ],
    [
      'past its Trial, locked',
      () => {
        stored = { ...stored, ...trialTo('2026-12-20'), locked: true };
      },
      'Continua só para consulta até 31/12 e desliga no fim do mês.',
    ],
  ])('off %s: the window opens on when, and what the church loses comes with it', async (_, given, said) => {
    const when = said.replace(
      '%s',
      'Desliga agora ou, se houver um evento acontecendo, quando ele terminar.',
    );
    given();
    open();

    expect(await ask()).toHaveTextContent(
      `Quando desliga${when}O que muda na igrejaQuando desligar, a Escala de voluntários some para todos da igreja`,
    );
  });

  it.each([
    ['open, its clearing days included', billed('open')],
    ['open with no payer', billed('no-payer')],
  ])('off with a Bill %s: it is still owed, and no month is called paid (#2057)', async (_, bills) => {
    caller = OWNER;
    billing = bills;
    stored = { ...stored, ...trialTo('2026-11-20') };
    open();

    const asked = await ask();
    await waitFor(() =>
      expect(asked).toHaveTextContent(
        'Desligar não cancela a fatura em aberto: ela continua valendo.',
      ),
    );
    expect(asked).toHaveTextContent(
      'Continua funcionando até 31/12 e desliga no fim do mês.',
    );
    expect(asked).not.toHaveTextContent(/mês pago|reembolso|atrasada/);
  });

  it.each([
    ['there is no Bill', NO_BILLS],
    ['this month’s Bill had nothing to pay', billed('nothing-to-pay')],
    ['the paid Bill covers only days before', billed('paid', 'pro-rated')],
  ])('off while %s: no month is called paid, and nothing is owed (#2057)', async (_, bills) => {
    caller = OWNER;
    billing = bills;
    stored = { ...stored, ...trialTo('2026-11-20') };
    open();

    const asked = await ask();
    await waitFor(() =>
      expect(button(TURN_OFF)).toHaveAttribute('aria-disabled', 'false'),
    );
    expect(asked).toHaveTextContent(
      'Continua funcionando até 31/12 e desliga no fim do mês.',
    );
    expect(asked).not.toHaveTextContent(/mês pago|reembolso|não cancela/);
  });

  it('off after its Trial: an Admin without bills reads the same whatever the Bills are, and asks for none (#2057)', async () => {
    let billingReads = 0;
    mswServer.use(
      http.get(`${API}/billing`, () => {
        billingReads += 1;
        return HttpResponse.json(billed('open'));
      }),
    );
    stored = { ...stored, ...trialTo('2026-11-20') };
    open();

    const asked = await ask();
    expect(asked).toHaveTextContent(
      'Continua funcionando até 31/12 e desliga no fim do mês.',
    );
    expect(asked).not.toHaveTextContent(/mês pago|reembolso|não cancela/);
    expect(billingReads).toBe(0);
  });

  it('confirms nothing while the Bills as they are now are unread (#2057)', async () => {
    caller = OWNER;
    mswServer.use(
      http.get(`${API}/billing`, () =>
        HttpResponse.json({ error: 'BOOM', message: 'x' }, { status: 422 }),
      ),
    );
    stored = { ...stored, ...trialTo('2026-11-20') };
    open();

    const asked = await ask();
    expect(await within(asked).findByRole('alert')).toBeVisible();
    expect(button(TURN_OFF)).toHaveAttribute('aria-disabled', 'true');
  });

  it("off after its Trial late on a month's last day: that month, in the Church's day", async () => {
    // 23:30 on 31/12 in São Paulo, already 01/01 in UTC.
    setTestClock({
      instant: parseInstant({ value: '2027-01-01T02:30:00.000Z' }),
    });
    stored = { ...stored, ...trialTo('2026-12-20') };
    open();

    expect(await ask()).toHaveTextContent('Continua funcionando até 31/12');
  });

  it('off after its Trial while locked: it stays read-only, with nothing about a paid month', async () => {
    stored = { ...stored, ...trialTo('2026-12-20'), locked: true };
    open();

    const asked = await ask();
    expect(asked).toHaveTextContent(
      'Continua só para consulta até 31/12 e desliga no fim do mês.',
    );
    expect(asked).not.toHaveTextContent('mês pago');
  });

  it('waiting for the month’s end while locked: read-only until then', async () => {
    stored = {
      ...stored,
      locked: true,
      turningOff: {
        kind: 'requested',
        requestedAt: '2026-12-21T15:00:00.000Z',
        appliesNotBefore: '2027-01-01T03:00:00.000Z',
        latestAt: '2027-01-02T03:00:00.000Z',
      },
    };
    open();

    expect(
      await screen.findByRole('listitem', { name: NAME }),
    ).toHaveTextContent('desliga depois de 31/12');
    expect(await openDetails()).toHaveTextContent(
      'Continua só para consulta até 31/12 e depois desliga.',
    );
  });

  it('never tried: says what it costs before the switch is used too', async () => {
    stored = { ...stored, isOn: false };
    open();

    expect(
      await screen.findByRole('listitem', { name: NAME }),
    ).toHaveTextContent('30 dias grátis, depois R$ 99/mês');
  });

  it('on inside its Trial: says until when it is free, to who sees bills too', async () => {
    caller = OWNER;
    stored = { ...stored, ...trialTo('2027-01-19') };
    open();

    expect(
      await screen.findByRole('listitem', { name: NAME }),
    ).toHaveTextContent(/Em teste.*Grátis até 19\/01, depois R\$\s99\/mês/);
  });

  it('on after its Trial: says nothing more of it', async () => {
    stored = { ...stored, ...trialTo('2026-12-20') };
    open();
    await theSwitch();

    const item = screen.getByRole('listitem', { name: NAME });
    expect(item).toHaveTextContent(/Ligada.*R\$\s99\/mês/);
    expect(item).not.toHaveTextContent(/teste|grátis|depois/i);
  });

  it('off inside its Trial: says the days that turning on again still gives', async () => {
    stored = { ...stored, isOn: false, ...trialTo('2027-01-19') };
    open();
    await theSwitch();

    expect(screen.getByRole('listitem', { name: NAME })).toHaveTextContent(
      /Desligada.*Grátis até 19\/01, depois R\$\s99\/mês/,
    );
  });

  it('off after its Trial: says from which day it counts, not that it is charged then', async () => {
    stored = { ...stored, isOn: false, ...trialTo('2026-12-20') };
    open();
    await theSwitch();

    const item = screen.getByRole('listitem', { name: NAME });
    expect(item).toHaveTextContent(
      /R\$\s99\/mês, a partir do dia em que ligar/,
    );
    expect(item).not.toHaveTextContent(/grátis/i);
  });
});

describe('the confirm window', () => {
  it('turning off changes nothing yet, says what it means and names each Open Cycle', async () => {
    open();
    const asked = await ask();

    expect(asked).toHaveAccessibleName('Desligar a Escala de voluntários?');
    expect(asked).toHaveAccessibleDescription(
      'A mudança vale para a igreja toda.',
    );
    expect(switchBehind()).toBeChecked();
    const church = within(asked).getByRole('region', {
      name: 'O que muda na igreja',
    });
    expect(church).toHaveTextContent(
      'Os eventos, os ciclos e as datas continuam; só deixa de aparecer quem serve, onde e quando. Os dados da escala ficam guardados por 12 meses e depois são apagados. Ao ligar antes disso, volta tudo.',
    );
    expect(church).toHaveTextContent(
      'As pessoas deixam de ver as escalas destes ciclos, que continuam abertos:',
    );
    expect(church).toHaveTextContent('Dezembro 2026, com datas até 31/12/2026');
    expect(church).toHaveTextContent('Novembro 2026, com datas até 30/11/2026');
    expect(button(TURN_OFF)).toHaveAttribute('aria-disabled', 'false');
    expect(saved).toEqual([]);
  });

  it('turning on says what comes back, and names no Cycle', async () => {
    stored.isOn = false;
    open();
    const asked = await ask();

    expect(asked).toHaveAccessibleName('Ligar a Escala de voluntários?');
    expect(switchBehind()).not.toBeChecked();
    expect(asked).toHaveTextContent('Volta tudo o que estava guardado.');
    expect(asked).not.toHaveTextContent('Todos os ministérios começam');
    expect(asked).not.toHaveTextContent('Dezembro 2026');
  });

  it('turning on for the first time says every Ministry starts serving, and promises nothing back', async () => {
    stored = { ...stored, isOn: false, dataRetention: null };
    open();
    const asked = await ask();

    expect(asked).toHaveTextContent(
      'Todos os ministérios começam usando a escala. Para tirar um, abra Configurações › Escala de voluntários na página dele.',
    );
    expect(asked).not.toHaveTextContent('guardado');
  });

  it.each([
    ['Cancelar', () => userEvent.click(button('Cancelar'))],
    ['Escape', () => userEvent.keyboard('{Escape}')],
  ])('closed with %s leaves the switch as it was, with the focus back on it', async (_, close) => {
    open();
    await ask();
    await close();

    await noWindow();
    expect(await theSwitch()).toBeChecked();
    await waitFor(async () => expect(await theSwitch()).toHaveFocus());
    expect(saved).toEqual([]);
  });

  it('is left with no question by going to another page', async () => {
    const { router } = open();
    await ask();
    await act(() => router.navigate({ to: '/app/notifications' }));

    expect(router.state.location.pathname).toBe('/app/notifications');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(saved).toEqual([]);
  });

  it('survives a check that changes nothing', async () => {
    open();
    await ask();
    returnToTab();
    await waitFor(() => expect(reads).toBe(2));

    expect(await theWindow()).toBeVisible();
    expect(button(TURN_OFF)).toHaveAttribute('aria-disabled', 'false');
  });

  it.each([
    ['made it', () => (stored.isOn = false)],
    [
      'asked for it, and it waits',
      () =>
        (stored.turningOff = {
          ...WAITING,
          latestAt: '2026-12-27T22:00:00.000Z',
        }),
    ],
  ])('says so, with nothing left to confirm, when another Admin already %s', async (_, meanwhile) => {
    open();
    const asked = await ask();
    meanwhile();
    returnToTab();

    expect(
      await within(asked).findByText(
        'Essa mudança já tinha sido feita. É assim que está agora.',
      ),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: TURN_OFF })).toBeNull();

    await userEvent.click(
      within(asked).getAllByRole('button', { name: 'Fechar' })[0],
    );
    await noWindow();
    expect(saved).toEqual([]);
  });

  it.each([
    ['an Admin', { isChurchAdmin: true }, m.error_module_turn_on_blocked],
    ['who sees bills', OWNER, m.error_bill_overdue],
  ])('tells %s when a Bill went overdue meanwhile, and turns nothing on', async (_, who, said) => {
    caller = who;
    stored.isOn = false;
    open();
    const asked = await ask();
    turnOnBlocked = true;
    returnToTab();

    expect(await within(asked).findByText(said())).toBeVisible();
    expect(screen.queryByRole('button', { name: TURN_ON })).toBeNull();
  });
});

describe('what the confirm window says of the payment', () => {
  const payment = async () =>
    within(await theWindow()).getByRole('region', {
      name: 'O que muda no pagamento',
    });
  const CALCULATING = 'Calculando a próxima fatura…';

  it('turning off: the price, when it stops and the next Bill with and without the change', async () => {
    caller = OWNER;
    open();
    await ask();

    const region = await payment();
    await waitFor(() =>
      expect(region).toHaveTextContent(
        'Próxima fatura, de 01/01Nada a pagar. Sem essa mudança: R$ 99,00.',
      ),
    );
    expect(region).toHaveTextContent(
      'PreçoR$ 99/mês, pela faixa de 151 a 500 membros',
    );
    expect(region).not.toHaveTextContent('Quem cuida das faturas');
    expect(previews).toHaveLength(2);
    expect(previews).toEqual(
      expect.arrayContaining([
        { changes: [] },
        { changes: [{ module: 'scheduling', isOn: false }] },
      ]),
    );
  });

  it.each([
    ['with nothing to pay without it either', [], ''],
    [
      'and what the Bill would be without it',
      [JANUARY_LINE],
      'Sem essa mudança: R$ 99,00.',
    ],
  ])('turning off at once: no Bill comes, %s (#2058)', async (_, lines, without) => {
    caller = OWNER;
    mswServer.use(
      http.post(`${MODULES}/next-bill`, async ({ request }) => {
        const body = (await request.json()) as PreviewNextBillBody;
        const totalCentavos = lines.length * JANUARY_LINE.amountCentavos;
        return HttpResponse.json({
          ...billFor(body),
          ...(body.changes.length > 0
            ? { noBillReason: 'no-module' }
            : { lines, totalCentavos }),
        });
      }),
    );
    open();
    await ask();

    const region = await payment();
    await waitFor(() =>
      expect(region).toHaveTextContent(
        `Próxima faturaNenhuma fatura: nenhum módulo pago ligado.${without}`,
      ),
    );
    expect(region).not.toHaveTextContent('Nada a pagar');
  });

  it('turning on again after the Trial: the total with its due day', async () => {
    caller = OWNER;
    stored = {
      ...stored,
      isOn: false,
      trial: { startedAt: '2026-11-01T12:00:00.000Z', lastDay: '2026-11-30' },
      chargeableFrom: '2026-12-01',
    };
    open();
    await ask();

    const region = await payment();
    await waitFor(() =>
      expect(region).toHaveTextContent(
        'Próxima fatura, de 01/01R$ 140,50, com vencimento em 10/01. Sem essa mudança: R$ 0,00.',
      ),
    );
  });

  it('turning on for the first time: the Bill its first charge comes on, with this one unchanged', async () => {
    caller = OWNER;
    stored = { ...stored, isOn: false };
    mswServer.use(
      http.post(`${MODULES}/next-bill`, async ({ request }) => {
        const body = (await request.json()) as PreviewNextBillBody;
        return HttpResponse.json({
          ...billFor({ changes: [] }),
          notes:
            body.changes.length > 0
              ? [
                  {
                    module: 'scheduling',
                    chargeableFrom: '2027-01-25',
                    firstBillOn: '2027-02-01',
                  },
                ]
              : [],
        });
      }),
    );
    open();
    await ask();

    const region = await payment();
    await waitFor(() =>
      expect(region).toHaveTextContent(
        'Primeira cobrançaNa fatura de 01/02.Próxima fatura, de 01/01Nada a pagar, com ou sem essa mudança.',
      ),
    );
    expect(region).toHaveTextContent(
      'Quando começa a pagar30 dias grátis, até 24/01. Depois, R$ 99/mês.',
    );
  });

  it('a Bill the change leaves alone says so, with what it still costs', async () => {
    caller = OWNER;
    mswServer.use(
      http.post(`${MODULES}/next-bill`, () =>
        HttpResponse.json(billFor({ changes: [] })),
      ),
    );
    open();
    await ask();

    const region = await payment();
    await waitFor(() =>
      expect(region).toHaveTextContent(
        'Não muda: R$ 99,00, com vencimento em 10/01.',
      ),
    );
  });

  it('shows an Admin without bills the price, when it starts and who takes care of the bills, and asks for no amount', async () => {
    stored = { ...stored, isOn: false };
    open();
    await ask();

    const region = await payment();
    expect(region).toHaveTextContent(
      'PreçoR$ 99/mês, pela faixa de 151 a 500 membros',
    );
    expect(region).toHaveTextContent(
      'Quando começa a pagar30 dias grátis, até 24/01. Depois, R$ 99/mês.',
    );
    expect(region).toHaveTextContent(
      'Quem cuida das faturasO Responsável e quem tem o perfil Financeiro.',
    );
    expect(region).not.toHaveTextContent('Próxima fatura');
    expect(button(TURN_ON)).toHaveAttribute('aria-disabled', 'false');
    expect(previews).toEqual([]);
  });

  it('confirms nothing while the amounts are asked for, and says so', async () => {
    caller = OWNER;
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    mswServer.use(
      http.post(`${MODULES}/next-bill`, async ({ request }) => {
        const body = (await request.json()) as PreviewNextBillBody;
        await held;
        return HttpResponse.json(billFor(body));
      }),
    );
    open();
    const asked = await ask();

    expect(within(asked).getByText(CALCULATING)).toBeVisible();
    expect(button(TURN_OFF)).toHaveAttribute('aria-disabled', 'true');
    expect(button(TURN_OFF)).toHaveAccessibleDescription(CALCULATING);
    await userEvent.click(button(TURN_OFF));
    expect(saved).toEqual([]);

    release();
    await within(asked).findByText('Nada a pagar.');
    expect(within(asked).queryByText(CALCULATING)).toBeNull();
    await confirm(TURN_OFF);
    await waitFor(() => expect(saved).toHaveLength(1));
  });

  it('confirms nothing when either amount fails, and tries both again', async () => {
    caller = OWNER;
    let failing = true;
    mswServer.use(
      http.post(`${MODULES}/next-bill`, async ({ request }) => {
        const body = (await request.json()) as PreviewNextBillBody;
        return failing && body.changes.length === 0
          ? HttpResponse.json({ error: 'BOOM', message: 'x' }, { status: 422 })
          : HttpResponse.json(billFor(body));
      }),
    );
    open();
    const asked = await ask();

    expect(await within(asked).findByRole('alert')).toHaveTextContent(
      'Não foi possível calcular a próxima fatura.',
    );
    expect(asked).not.toHaveTextContent('Sem essa mudança');
    expect(button(TURN_OFF)).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(button(TURN_OFF));
    expect(saved).toEqual([]);

    failing = false;
    await userEvent.click(
      within(asked).getByRole('button', { name: m.common_retry() }),
    );
    await within(asked).findByText('Nada a pagar.');
    await confirm(TURN_OFF);
    await waitFor(() => expect(saved).toHaveLength(1));
  });

  it('asks for the amounts again each time it opens, never showing old ones as settled', async () => {
    caller = OWNER;
    open();
    const first = await ask();
    await within(first).findByText('Nada a pagar.');
    await userEvent.click(button('Cancelar'));
    await noWindow();
    expect(previews).toHaveLength(2);

    range = { memberCount: 501, memberRange: { from: 501, upTo: 1000 } };
    const second = await ask();
    await within(second).findByText('Nada a pagar.');
    expect(previews).toHaveLength(4);
  });

  it('asks for the missing billing details again once a cancelled turn-off settles, even a failed one', async () => {
    caller = OWNER;
    stored.turningOff = WAITING;
    mswServer.use(
      http.delete(`${MODULES}/scheduling/turn-off`, () =>
        HttpResponse.json({ error: 'BOOM', message: 'x' }, { status: 500 }),
      ),
    );
    open();
    await waitFor(() => expect(profileReads).toBe(1));
    await cancelTurnOff();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível cancelar. Tente novamente.',
    );
    await waitFor(() => expect(profileReads).toBe(2));
    expect(previews).toEqual([]);
  });
});

describe('a cancel refused until an overdue Bill is paid (#1918)', () => {
  it('shows the server’s sentence, with the turn-off still waiting', async () => {
    const message = m.error_module_turn_off_held_billing();
    stored.turningOff = WAITING;
    mswServer.use(
      http.delete(`${MODULES}/scheduling/turn-off`, () =>
        HttpResponse.json(
          { error: 'MODULE_TURN_OFF_AUTOMATIC', message },
          { status: 409 },
        ),
      ),
    );
    open();
    await screen.findByText('Desligando');
    await cancelTurnOff();

    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(screen.getByText('Desligando')).toBeVisible();
  });
});

describe('confirming', () => {
  it("turns off at once, and the person's own pages follow with no reload", async () => {
    queryClient.setQueryData(CHURCH_OPTIONS_KEY, { churches: [] });
    const { router } = open();
    await ask();
    expect(accessHasScheduling).toBe(true);
    await confirm(TURN_OFF);

    expect(await screen.findByText('Desligada')).toBeVisible();
    // Before going anywhere: opening another page would read it again by itself.
    await waitFor(() => expect(accessHasScheduling).toBe(false));
    expect(queryClient.getQueryState(CHURCH_OPTIONS_KEY)?.isInvalidated).toBe(
      true,
    );
    expect(saved).toEqual([
      { changes: [{ module: 'scheduling', isOn: false }] },
    ]);
    await noWindow();
    expect(await theSwitch()).not.toBeChecked();
    await waitFor(async () => expect(await theSwitch()).toHaveFocus());
    expect(await screen.findByText('Mudanças salvas')).toBeVisible();

    await act(() => router.navigate({ to: '/app/availability' }));
    expect(
      await screen.findByRole('heading', { name: m.scheduling_off_title() }),
    ).toBeVisible();
    await userEvent.click(screen.getByRole('link', { name: 'Abrir Módulos' }));

    await ask();
    await confirm(TURN_ON);
    await waitFor(() => expect(screen.queryByText('Desligada')).toBeNull());
    expect(await theSwitch()).toBeChecked();
    await waitFor(() => expect(accessHasScheduling).toBe(true));
    await act(() => router.navigate({ to: '/app/availability' }));
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: m.nav_availability(),
      }),
    ).toBeVisible();
  });

  it("shows the server's answer, not what was asked", async () => {
    open();
    await ask();
    mswServer.use(http.patch(MODULES, () => HttpResponse.json(answer())));
    await confirm(TURN_OFF);

    await noWindow();
    expect(await theSwitch()).toBeChecked();
  });

  it('gives no error when another Admin already turned it off', async () => {
    open();
    await ask();
    stored.isOn = false;
    await confirm(TURN_OFF);

    expect(await screen.findByText('Desligada')).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the window and says so when the save fails', async () => {
    open();
    await ask();
    mswServer.use(
      http.patch(MODULES, () =>
        HttpResponse.json({ error: 'BOOM', message: 'x' }, { status: 500 }),
      ),
    );
    await confirm(TURN_OFF);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível salvar. Tente novamente.',
    );
    expect(await theWindow()).toBeVisible();
    expect(button(TURN_OFF)).toHaveFocus();
    expect(switchBehind()).toBeChecked();

    // The next time it is asked, the failure is forgotten.
    await userEvent.click(button('Cancelar'));
    await noWindow();
    await ask();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('is not undone by a check that left before the save', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    open();
    await ask();
    const before = answer();
    mswServer.use(
      http.get(
        MODULES,
        async () => {
          await held;
          return HttpResponse.json(before);
        },
        { once: true },
      ),
    );
    returnToTab();
    await confirm(TURN_OFF);
    expect(await screen.findByText('Desligada')).toBeVisible();
    release();
    await new Promise((resolve) => setTimeout(resolve, 100));

    await noWindow();
    expect(await theSwitch()).not.toBeChecked();
  });
});

describe('a turn-off that waits', () => {
  beforeEach(() => {
    running = true;
  });

  it('says the latest time in the Church time zone, and only Cancelar cancels it', async () => {
    open();
    await ask();
    await confirm(TURN_OFF);
    await noWindow();

    const row = screen.getByRole('listitem', { name: NAME });
    expect(await within(row).findByText('Desligando')).toBeVisible();
    expect(row).toHaveTextContent('desliga depois do evento');
    expect(await theSwitch()).toBeChecked();
    expect(screen.queryByText('Mudanças salvas')).toBeNull();
    await flip();
    expect(await theSwitch()).toBeChecked();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText(/já tinha sido feita/)).toBeNull();
    expect(cancels).toBe(0);

    const details = await openDetails();
    expect(details).toHaveTextContent(
      'o mais tardar em 20/12/2026 19:00, no horário da igreja',
    );
    // Only on the cell: never said twice.
    expect(
      within(details).queryByRole('button', { name: 'Cancelar desligamento' }),
    ).toBeNull();
    await userEvent.keyboard('{Escape}');
    await noWindow();
    expect(cancels).toBe(0);
    await cancelTurnOff();
    expect(
      await screen.findByText(
        'Desligamento cancelado. A Escala de voluntários continua ligada.',
      ),
    ).toBeVisible();
    expect(cancels).toBe(1);
    expect(screen.queryByText('Desligando')).toBeNull();
    expect(await theSwitch()).toBeChecked();
    expect(await theSwitch()).toHaveFocus();
    expect(saved).toHaveLength(1);
  });

  it("waiting for the month's end: says its last day, as the window did, and Cancelar cancels it", async () => {
    setTestClock({
      instant: parseInstant({ value: '2026-12-22T02:30:00.000Z' }),
    });
    stored.turningOff = {
      kind: 'requested',
      requestedAt: '2026-12-21T15:00:00.000Z',
      // 00:00 on 01/01 in São Paulo.
      appliesNotBefore: '2027-01-01T03:00:00.000Z',
      latestAt: '2027-01-02T03:00:00.000Z',
    };
    open();

    const row = await screen.findByRole('listitem', { name: NAME });
    expect(await within(row).findByText('Desligando')).toBeVisible();
    expect(row).toHaveTextContent('funciona até 31/12');
    const details = await openDetails();
    expect(details).toHaveTextContent(
      'Continua funcionando até 31/12 e depois desliga.',
    );
    expect(details).not.toHaveTextContent('Há um evento acontecendo agora');
    await userEvent.keyboard('{Escape}');
    await noWindow();
    await cancelTurnOff();
    expect(
      await screen.findByText(
        'Desligamento cancelado. A Escala de voluntários continua ligada.',
      ),
    ).toBeVisible();
    expect(cancels).toBe(1);
  });

  it("past the month's end, held by a running block: says so as during the Trial", async () => {
    setTestClock({
      instant: parseInstant({ value: '2027-01-01T04:00:00.000Z' }),
    });
    stored.turningOff = {
      kind: 'requested',
      requestedAt: '2026-12-21T15:00:00.000Z',
      appliesNotBefore: '2027-01-01T03:00:00.000Z',
      latestAt: '2027-01-02T03:00:00.000Z',
    };
    open();

    const row = await screen.findByRole('listitem', { name: NAME });
    await within(row).findByText('Desligando');
    expect(row).toHaveTextContent('desliga depois do evento');
    const details = await openDetails();
    expect(details).toHaveTextContent(
      'o mais tardar em 02/01/2027 00:00, no horário da igreja',
    );
    expect(details).not.toHaveTextContent('depois desliga');
  });

  it.each([
    [
      'who sees the bills to pay first',
      OWNER,
      'Este desligamento não pode ser cancelado enquanto houver uma fatura em atraso.',
      { locked: true },
    ],
    [
      'who sees the bills to pay first, its Lock still waiting',
      OWNER,
      'Este desligamento não pode ser cancelado enquanto houver uma fatura em atraso.',
      { lockWaiting: true },
    ],
    [
      'an Admin to ask the Owner',
      { isChurchAdmin: true },
      'Este desligamento não pode ser cancelado agora. Fale com o Responsável pela igreja.',
      { locked: true },
    ],
  ])('due at the month’s end while locked, or while its Lock waits: offers no cancel and tells %s', async (_, who, said, lock) => {
    setTestClock({
      instant: parseInstant({ value: '2027-01-01T04:00:00.000Z' }),
    });
    caller = who;
    stored = { ...stored, ...lock };
    stored.turningOff = {
      kind: 'requested',
      requestedAt: '2026-12-21T15:00:00.000Z',
      appliesNotBefore: '2027-01-01T03:00:00.000Z',
      latestAt: '2027-01-02T03:00:00.000Z',
    };
    open();

    expect(
      await screen.findByRole('listitem', { name: NAME }),
    ).toHaveTextContent(said);
    expect(
      screen.queryByRole('button', { name: 'Cancelar desligamento' }),
    ).toBeNull();
  });

  it('asked inside the Trial and locked since: a running block holds it, and it can still be cancelled', async () => {
    caller = OWNER;
    stored.locked = true;
    stored.turningOff = WAITING;
    open();

    const row = await screen.findByRole('listitem', { name: NAME });
    expect(row).toHaveTextContent('desliga depois do evento');
    expect(row).not.toHaveTextContent('não pode ser cancelado');
    await cancelTurnOff();
    await waitFor(() => expect(cancels).toBe(1));
  });

  it('a cancel that comes too late says it is already off, shows it off and never turns it on', async () => {
    stored.turningOff = WAITING;
    open();
    await screen.findByText('Desligando');
    stored = { ...stored, isOn: false, turningOff: null, listPriceReais: 99 };
    await cancelTurnOff();

    expect(
      await screen.findByText(
        'Não deu tempo de cancelar: a Escala de voluntários já está desligada.',
      ),
    ).toBeVisible();
    expect(await theSwitch()).not.toBeChecked();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(saved).toEqual([]);
  });

  it('a cancel another Admin already made gives no error', async () => {
    stored.turningOff = WAITING;
    open();
    await screen.findByText('Desligando');
    stored.turningOff = null;
    await cancelTurnOff();

    expect(
      await screen.findByText(
        'Desligamento cancelado. A Escala de voluntários continua ligada.',
      ),
    ).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(await theSwitch()).toBeChecked();
  });

  it('keeps waiting and says so when the cancel fails', async () => {
    stored.turningOff = WAITING;
    mswServer.use(
      http.delete(`${MODULES}/scheduling/turn-off`, () =>
        HttpResponse.json({ error: 'BOOM', message: 'x' }, { status: 500 }),
      ),
    );
    open();
    await screen.findByText('Desligando');
    await cancelTurnOff();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível cancelar. Tente novamente.',
    );
    expect(screen.getByText('Desligando')).toBeVisible();
  });

  it('checks again every minute until it applies, then the pages follow and the checks stop', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    stored.turningOff = WAITING;
    const { router } = open();
    await screen.findByText('Desligando');
    expect(reads).toBe(1);

    await act(() => vi.advanceTimersByTimeAsync(MINUTE_MS + 1000));
    await waitFor(() => expect(reads).toBe(2));
    expect(screen.getByText('Desligando')).toBeVisible();

    stored = { ...stored, isOn: false, turningOff: null, listPriceReais: 99 };
    await act(() => vi.advanceTimersByTimeAsync(MINUTE_MS + 1000));
    expect(await screen.findByText('Desligada')).toBeVisible();
    await waitFor(() => expect(accessHasScheduling).toBe(false));
    const last = reads;
    await act(() => vi.advanceTimersByTimeAsync(3 * MINUTE_MS));
    expect(reads).toBe(last);

    await act(() => router.navigate({ to: '/app/availability' }));
    expect(
      await screen.findByRole('heading', { name: m.scheduling_off_title() }),
    ).toBeVisible();
  });

  it('asks nothing every minute while nothing waits', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    open();
    await theSwitch();
    await act(() => vi.advanceTimersByTimeAsync(3 * MINUTE_MS));
    expect(reads).toBe(1);
  });
});

describe('the next step of a Module that is on (#2038)', () => {
  const row = () => screen.findByRole('listitem', { name: NAME });
  const link = () =>
    screen.findByRole('link', { name: 'Ver os passos no Início' });
  const noStep = async () => {
    const item = await row();
    expect(item).not.toHaveTextContent('Próximo passo');
  };

  it.each([
    [
      { hasMinistry: false, hasMinistryWithSectorsAndRoles: false },
      'Próximo passo: crie os ministérios e abra um ciclo.',
    ],
    [
      { hasMinistryWithSectorsAndRoles: false },
      'Próximo passo: cadastre os setores e as funções de um ministério e abra um ciclo.',
    ],
    [{}, 'Próximo passo: abra um ciclo.'],
  ])('with %o says the first thing left, with the way to the steps', async (given, said) => {
    setupProgress = { ...setupProgress, hasEverOpenedCycle: false, ...given };
    open();

    expect(await link()).toHaveAttribute('href', '/app#home-setup');
    expect(await row()).toHaveTextContent(said);
  });

  it('comes once the turn-on is saved, not before', async () => {
    stored = { ...stored, isOn: false };
    setupProgress = { ...setupProgress, hasEverOpenedCycle: false };
    open();
    await noStep();
    await ask();
    expect(setupReads).toBe(0);

    await confirm(TURN_ON);

    expect(await link()).toBeVisible();
  });

  it('says nothing to a Church that already opened a Cycle', async () => {
    open();

    await waitFor(() => expect(setupReads).toBe(1));
    await theSwitch();
    await noStep();
  });

  it.each([
    ['locked', { locked: true }],
    ['turning off', { turningOff: WAITING }],
  ])('says nothing while %s', async (_, given) => {
    stored = { ...stored, ...given };
    setupProgress = { ...setupProgress, hasEverOpenedCycle: false };
    open();

    await waitFor(() => expect(setupReads).toBe(1));
    await noStep();
  });
});

describe('the missing billing details alert', () => {
  const ALERT = 'Adicione os dados de cobrança';
  const UNSAVED: GetBillingProfile200 = {
    ...SAVED_PROFILE,
    saved: false,
    savedAt: null,
  };

  it('asks who sees the bills for the Billing Profile while a paid Module is on and none is saved', async () => {
    caller = { isChurchAdmin: true, seesBills: true };
    billingProfile = UNSAVED;
    open();

    const alert = await screen.findByRole('status', { name: ALERT });
    expect(alert).toHaveTextContent(m.billing_profile_alert_short());
    // Módulos has no Dados de cobrança of its own: the alert links to Faturamento.
    expect(
      within(alert).getByRole('link', { name: 'Adicionar dados de cobrança' }),
    ).toHaveAttribute('href', '/app/billing');
  });

  it('is not there for an Admin without bills, and nothing asks for the profile', async () => {
    billingProfile = UNSAVED;
    open();

    expect(await theSwitch()).toBeChecked();
    expect(screen.queryByRole('status', { name: ALERT })).toBeNull();
    expect(profileReads).toBe(0);
  });

  it('is not there while no paid Module is on', async () => {
    caller = { isChurchAdmin: true, seesBills: true };
    billingProfile = { ...UNSAVED, paidModuleOn: false };
    open();
    expect(await theSwitch()).toBeInTheDocument();
    await waitFor(() => expect(profileReads).toBe(1));
    expect(screen.queryByRole('status', { name: ALERT })).toBeNull();
  });

  it('appears with no reload once the paid Module is turned on', async () => {
    caller = { isChurchAdmin: true, seesBills: true };
    stored.isOn = false;
    mswServer.use(
      http.get(`${API}/billing/profile`, () => {
        profileReads += 1;
        return HttpResponse.json({ ...UNSAVED, paidModuleOn: stored.isOn });
      }),
    );
    open();
    expect(await theSwitch()).not.toBeChecked();
    await waitFor(() => expect(profileReads).toBe(1));
    expect(screen.queryByRole('status', { name: ALERT })).toBeNull();

    await ask();
    await confirm(TURN_ON);

    expect(await screen.findByRole('status', { name: ALERT })).toBeVisible();
  });

  it('holds the page until it is known, so nothing jumps when it comes', async () => {
    caller = { isChurchAdmin: true, seesBills: true };
    let answer = () => {};
    const asked = new Promise<void>((resolve) => {
      answer = resolve;
    });
    mswServer.use(
      http.get(`${API}/billing/profile`, async () => {
        await asked;
        return HttpResponse.json(UNSAVED);
      }),
    );
    open();
    await waitFor(() => expect(reads).toBe(1));
    expect(
      await screen.findByRole('status', { name: m.church_modules_loading() }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('switch')).toBeNull();

    answer();

    expect(await theSwitch()).toBeVisible();
    expect(screen.getByRole('status', { name: ALERT })).toBeVisible();
  });

  it('does not hold the page when the profile cannot be read', async () => {
    caller = { isChurchAdmin: true, seesBills: true };
    mswServer.use(
      http.get(`${API}/billing/profile`, () =>
        HttpResponse.json({}, { status: 500 }),
      ),
    );
    open();

    expect(await theSwitch()).toBeVisible();
    expect(screen.queryByRole('status', { name: ALERT })).toBeNull();
  });

  it('is not there once the profile is saved', async () => {
    caller = { isChurchAdmin: true, seesBills: true };
    open();
    expect(await theSwitch()).toBeInTheDocument();
    await waitFor(() => expect(profileReads).toBe(1));
    expect(screen.queryByRole('status', { name: ALERT })).toBeNull();
  });
});

describe('while a Bill is overdue', () => {
  const MONEY = /fatura|pag|cobran|R\$/i;

  beforeEach(() => {
    turnOnBlocked = true;
    stored.isOn = false;
  });

  it('tells an Admin, with no word about money, and turns nothing on', async () => {
    open();

    const alert = await screen.findByText(m.error_module_turn_on_blocked());
    expect(alert).toBeVisible();
    expect(m.error_module_turn_on_blocked()).not.toMatch(MONEY);
    expect(await theSwitch()).toHaveAttribute('aria-readonly', 'true');
    expect(screen.queryByText(m.error_bill_overdue())).toBeNull();
    expect(standingReads).toBe(0);
  });

  it('says it once, in the banner, to who sees the bills', async () => {
    caller = { isChurchAdmin: true, seesBills: true };
    open();

    expect(await screen.findByTestId('lock-banner')).toBeVisible();
    expect(await theSwitch()).toHaveAttribute('aria-readonly', 'true');
    expect(screen.queryByText(m.error_bill_overdue())).toBeNull();
    expect(screen.queryByText(m.error_module_turn_on_blocked())).toBeNull();
  });

  it.each([
    ['one Bill', 1, 'Para ligar, pague a fatura atrasada.'],
    ['two Bills', 2, 'Para ligar, pague as faturas atrasadas.'],
  ])('the off row says what turning on needs, on the switch too: %s (#2057)', async (_, overdue, reason) => {
    caller = OWNER;
    billing = { ...NO_BILLS, billCounts: { open: 0, overdue } };
    stored.dataRetention = {
      periodMonths: 12,
      deletionOn: '2027-12-28',
      toldDeletionOn: null,
      deletedOn: null,
    };
    open();

    const toggle = await theSwitch();
    await waitFor(() =>
      expect(toggle).toHaveAccessibleDescription(
        expect.stringContaining(reason),
      ),
    );
    const row = screen.getByRole('listitem', { name: NAME });
    expect(row).toHaveTextContent(reason);
    expect(row).toHaveTextContent(
      'Dados guardados. Serão apagados em 28/12/2027.',
    );
    const details = await openDetails();
    expect(details).toHaveTextContent(
      'Os dados ficam guardados e são apagados em 28/12/2027.',
    );
    expect(details).not.toHaveTextContent('Ao ligar antes desse dia');
  });

  it.each([
    ['an Admin without bills', undefined],
    ['the Owner', OWNER],
  ])('a locked Module says "Só para consulta", on the switch too: %s (#2057)', async (_, who) => {
    if (who) caller = who;
    stored = { ...stored, isOn: true, locked: true };
    open();

    expect(await theSwitch()).toHaveAccessibleDescription(
      expect.stringContaining('Só para consulta'),
    );
    expect(screen.getByRole('listitem', { name: NAME })).not.toHaveTextContent(
      /fatura|atrasad|R\$ (?!99\/mês)/,
    );
  });

  it('a late Bill that locks nothing yet shows no "Só para consulta" (#2057)', async () => {
    stored = { ...stored, isOn: true };
    open();

    await theSwitch();
    expect(screen.queryByText('Só para consulta')).toBeNull();
  });

  it('the off row sends an Admin to the Owner, with no word about a Bill (#2057)', async () => {
    open();

    const toggle = await theSwitch();
    expect(toggle).toHaveAccessibleDescription(
      expect.stringContaining('Para ligar, fale com o Responsável.'),
    );
    expect(screen.getByRole('listitem', { name: NAME })).not.toHaveTextContent(
      /fatura|pague|cobran/i,
    );
  });

  it('a Module with no price gives that as the reason, not the Bill (#2057)', async () => {
    caller = OWNER;
    stored.listPriceReais = null;
    open();

    expect(await theSwitch()).toHaveAccessibleDescription(
      expect.stringContaining('Este módulo ainda não tem preço.'),
    );
    expect(screen.getByRole('listitem', { name: NAME })).not.toHaveTextContent(
      'Para ligar',
    );
  });

  it('turning off says to who sees the bills that the debt stays, and calls no month paid', async () => {
    stored = {
      ...stored,
      isOn: true,
      trial: { startedAt: '2026-11-01T12:00:00.000Z', lastDay: '2026-11-30' },
    };
    caller = { isChurchAdmin: true, seesBills: true };
    open();
    const asked = await ask();

    expect(asked).toHaveTextContent(
      'Desligar não cancela a fatura atrasada: ela continua em aberto.',
    );
    expect(asked).not.toHaveTextContent('mês pago');
  });

  it('turning off tells an Admin no word about the debt', async () => {
    stored = {
      ...stored,
      isOn: true,
      listPriceReais: null,
      trial: { startedAt: '2026-11-01T12:00:00.000Z', lastDay: '2026-11-30' },
    };
    open();
    const asked = await ask();

    expect(asked).toHaveTextContent('desliga no fim do mês.');
    expect(asked).not.toHaveTextContent(/atrasad|mês pago|cobran/i);
  });

  it.each([
    ['applies', { schedulingLocked: true }],
    ['waits', { schedulingLockWaiting: true }],
  ])('says it once, in the banner, to an Admin while the Lock %s', async (_, lock) => {
    stored.isOn = true;
    caller = { isChurchAdmin: true, ...lock };
    open();

    expect(await screen.findByTestId('lock-banner')).toBeVisible();
    await theSwitch();
    expect(screen.queryByText(m.error_module_turn_on_blocked())).toBeNull();
  });
});

describe('a turn-off Billing asked for', () => {
  it.each([
    [
      'who sees the bills',
      OWNER,
      'Este desligamento é automático porque há uma fatura em atraso. Ele é cancelado quando a fatura for paga.',
    ],
    [
      'an Admin, with no word about a Bill',
      { isChurchAdmin: true },
      'Este desligamento é automático e não pode ser cancelado aqui. Fale com o Responsável pela igreja.',
    ],
  ])('tells on the cell why no button cancels it: %s', async (_, who, said) => {
    caller = who;
    stored.locked = true;
    stored.turningOff = { ...WAITING, kind: 'automatic' };
    open();

    const row = await screen.findByRole('listitem', { name: NAME });
    expect(row).toHaveTextContent(said);
    expect(row.textContent?.match(/fatura/g) ?? []).toHaveLength(
      said.match(/fatura/g)?.length ?? 0,
    );
    expect(within(row).queryByRole('button', { name: /Cancelar/ })).toBeNull();
  });

  it('says when it applies and offers no cancel', async () => {
    stored.locked = true;
    stored.turningOff = { ...WAITING, kind: 'automatic' };
    open();

    const row = await screen.findByRole('listitem', { name: NAME });
    // Locked now, which no line says; its turn-off is beside the price.
    expect(await within(row).findByText('Só para consulta')).toBeVisible();
    expect(within(row).queryByText('Desligando')).toBeNull();
    expect(row).toHaveTextContent('desliga depois do evento');
    const details = await openDetails();
    expect(details).toHaveTextContent(
      m.church_modules_scheduling_automatic_waiting({
        time: '20/12/2026 19:00',
      }),
    );
    expect(details).toHaveTextContent(m.church_modules_locked_note());
    expect(
      screen.queryByRole('button', {
        name: m.church_modules_cancel_turn_off(),
      }),
    ).toBeNull();
  });
});

describe('under a Courtesy (spec #1554, section 8)', () => {
  const row = async () => {
    await theSwitch();
    return screen.getByRole('listitem', { name: NAME });
  };

  beforeEach(() => {
    stored = { ...stored, isOn: false, free: { lastDay: '2027-06-30' } };
    mswServer.use(
      http.post(`${MODULES}/next-bill`, async ({ request }) => {
        const body = (await request.json()) as PreviewNextBillBody;
        previews.push(body);
        return HttpResponse.json({
          ...billFor(body),
          lines: [],
          totalCentavos: 0,
          noBillReason: 'courtesy',
        });
      }),
    );
  });

  it('says it once, beside the price, and "Sem fatura" in the window', async () => {
    caller = OWNER;
    open();

    expect(await row()).toHaveTextContent(
      'Cortesia até 30/06/2027, depois R$ 99/mês',
    );
    expect(document.body.textContent?.split('30/06/2027')).toHaveLength(2);
    const asked = await ask();
    expect(
      await within(asked).findByText('Sem fatura durante a cortesia.'),
    ).toBeVisible();
    expect(asked).toHaveTextContent(
      'Quando começa a pagarCortesia: sem custo até 30/06/2027. Depois, R$ 99/mês.',
    );
    await confirm(TURN_ON);
    await waitFor(() => expect(saved).toHaveLength(1));
  });

  it('says it beside the price of a Module that is on too', async () => {
    stored = { ...stored, isOn: true };
    open();

    expect(await row()).toHaveTextContent(
      'Cortesia até 30/06/2027, depois R$ 99/mês',
    );
  });

  it('speaks of no paid month in the turn-off window, to an Admin too', async () => {
    stored = {
      ...stored,
      isOn: true,
      trial: { startedAt: '2026-12-01T12:00:00.000Z', lastDay: '2026-12-20' },
      chargeableFrom: '2027-01-20',
    };
    open();
    const asked = await ask();

    expect(asked).toHaveTextContent(
      'Continua funcionando até 31/12 e desliga no fim do mês.',
    );
    expect(asked).not.toHaveTextContent(/pago|reembolso/);
  });

  it('shows an Admin only the row, and asks for no money', async () => {
    open();

    expect(await row()).toHaveTextContent(
      'Cortesia até 30/06/2027, depois R$ 99/mês',
    );
    expect(previews).toEqual([]);
    expect([profileReads, standingReads]).toEqual([0, 0]);
  });

  it('never says "teste" in the window', async () => {
    open();
    const item = await ask();
    expect(item).toHaveTextContent(
      'Cortesia: sem custo até 30/06/2027. Depois, R$ 99/mês.',
    );
    expect(item).not.toHaveTextContent('teste');
    expect(item).not.toHaveTextContent('grátis');
  });

  it("says the cost in the switch's description, and Space asks before changing it", async () => {
    open();
    const toggle = await theSwitch();
    // What is paid today, and the church size that sets the price.
    expect(toggle).toHaveAccessibleDescription(
      /Cortesia até 30\/06\/2027\s?, depois R\$\s99\/mês.*faixa de 151 a 500 membros/,
    );

    toggle.focus();
    await userEvent.keyboard(' ');

    expect(await theWindow()).toHaveTextContent(
      /Cortesia: sem custo até 30\/06\/2027\. Depois, R\$\s99\/mês\./,
    );
    expect(toggle).not.toBeChecked();
  });

  it('names no day or price while open-ended', async () => {
    caller = OWNER;
    stored = { ...stored, free: { lastDay: null } };
    open();

    expect(await row()).toHaveTextContent('Sem custo durante a cortesia');
    expect(await row()).not.toHaveTextContent(/R\$|até|depois/);
  });

  it('keeps the row quiet while an overdue Bill blocks turning on', async () => {
    turnOnBlocked = true;
    open();

    expect(await row()).not.toHaveTextContent('Cortesia');
  });

  it('says it in English', async () => {
    overwriteGetLocale(() => 'en');
    caller = OWNER;
    open();

    expect(
      await screen.findByRole('listitem', { name: 'Volunteer Scheduling' }),
    ).toHaveTextContent('Courtesy until 30/06/2027, then R$99/month');
    await userEvent.click(
      screen.getByRole('switch', { name: 'Volunteer Scheduling' }),
    );
    await waitForDialogFocus();
    expect(await theWindow()).toBeVisible();
    expect(
      await screen.findByText('No bill during the courtesy.'),
    ).toBeVisible();
  });

  it.each([
    { isOn: true, text: 'Continua funcionando até 31/12' },
    {
      isOn: false,
      text: 'Cortesia: sem custo até 31/12/2026. Depois, R$ 99/mês.',
    },
  ])('speaks of no money to the end of a month the ended Courtesy freed (on: $isOn)', async ({
    isOn,
    text,
  }) => {
    caller = OWNER;
    stored = {
      ...stored,
      isOn,
      trial: { startedAt: '2026-10-01T12:00:00.000Z', lastDay: '2026-10-30' },
      chargeableFrom: '2026-10-31',
      free: { lastDay: '2026-12-31' },
    };
    open();
    const item = await ask();
    expect(item).toHaveTextContent(text);
    expect(item).not.toHaveTextContent(/pago|reembolso|proporcional/);
  });

  it('shows nothing new to a Church with none', async () => {
    caller = OWNER;
    stored = { ...stored, free: null };
    mswServer.use(
      http.post(`${MODULES}/next-bill`, async ({ request }) =>
        HttpResponse.json(
          billFor((await request.json()) as PreviewNextBillBody),
        ),
      ),
    );
    open();

    expect(await row()).not.toHaveTextContent('Cortesia');
    const asked = await ask();
    await within(asked).findByText(/Sem essa mudança/);
    expect(asked).not.toHaveTextContent(/cortesia/i);
  });
});

describe.each([
  {
    locale: 'pt-BR' as const,
    name: NAME,
    turnOff: (months: number) =>
      `só deixa de aparecer quem serve, onde e quando. Os dados da escala ficam guardados por ${months} meses e depois são apagados. Ao ligar antes disso, volta tudo.`,
    off: (day: string) =>
      `Os dados ficam guardados e são apagados em ${day}. Ao ligar antes desse dia, volta tudo.`,
    short: {
      kept: (day: string) => `Dados guardados. Serão apagados em ${day}.`,
      told: 'Os dados serão apagados em 02/03/2028 se você não ligar.',
      refused: 'Os dados serão apagados em 02/03/2028.',
      deleted: 'Dados apagados em 02/03/2028.',
    },
    told: 'Os dados da Escala de voluntários serão apagados em 02/03/2028. Ligue o módulo antes dessa data para mantê-los.',
    refused:
      'Os dados da Escala de voluntários serão apagados em 02/03/2028. Para mantê-los, o módulo precisa ser ligado antes dessa data.',
    deleted: 'Os dados da Escala de voluntários foram apagados em 02/03/2028.',
    startsEmpty:
      'Os dados deste módulo foram apagados em 02/03/2028. Ele começa vazio: todos os ministérios voltam a usar a escala, com os tempos de preparo e de encerramento zerados.',
    comesBack: 'Volta tudo o que estava guardado.',
    first:
      'Todos os ministérios começam usando a escala. Para tirar um, abra Configurações › Escala de voluntários na página dele.',
    promise: /Nada (é|foi) apagado/,
    retention: /apagad|guardados/,
  },
  {
    locale: 'en' as const,
    name: 'Volunteer Scheduling',
    turnOff: (months: number) =>
      `only who serves, where and when stops showing. The scheduling data is kept for ${months} months and then deleted. Turn it on before that and everything comes back.`,
    off: (day: string) =>
      `The data is kept and will be deleted on ${day}. Turn it on before that day and everything comes back.`,
    short: {
      kept: (day: string) => `Data kept. It will be deleted on ${day}.`,
      told: 'The data will be deleted on 02/03/2028 unless you turn it on.',
      refused: 'The data will be deleted on 02/03/2028.',
      deleted: 'Data deleted on 02/03/2028.',
    },
    told: 'Volunteer Scheduling data will be deleted on 02/03/2028. Turn the module on before that date to keep it.',
    refused:
      'Volunteer Scheduling data will be deleted on 02/03/2028. To keep it, the module has to be turned on before then.',
    deleted: 'Volunteer Scheduling data was deleted on 02/03/2028.',
    startsEmpty:
      "This module's data was deleted on 02/03/2028. It starts empty: every Ministry uses scheduling again, with Prep and Wrap-up times back to 0.",
    comesBack: 'Everything that was kept comes back.',
    first:
      'Every Ministry starts out using scheduling. To take one out, open Settings › Volunteer Scheduling on its page.',
    promise: /Nothing (is|was) deleted/,
    retention: /deleted|is kept/,
  },
])('what happens to the data of an off Module ($locale)', (text) => {
  const TOLD = '2028-03-02';
  type Retention = NonNullable<Stored['dataRetention']>;
  const retention = (given: Partial<Retention>): Retention => ({
    periodMonths: 12,
    // The server names it while the data still waits to be deleted.
    deletionOn: given.deletedOn ? null : TOLD,
    toldDeletionOn: null,
    deletedOn: null,
    ...given,
  });
  /** Off since 01/03/2027, its Trial long over. */
  const off = (given: Partial<Retention> = {}) => {
    stored = {
      ...stored,
      isOn: false,
      trial: { startedAt: '2026-12-01T12:00:00.000Z', lastDay: '2026-12-30' },
      dataRetention: retention(given),
    };
  };
  const row = () => screen.findByRole('listitem', { name: text.name });
  const askIt = async () => {
    await userEvent.click(
      await screen.findByRole('switch', { name: text.name }),
    );
    return theWindow();
  };
  const at = (day: string) =>
    setTestClock({ instant: parseInstant({ value: `${day}T15:00:00.000Z` }) });

  beforeEach(() => {
    overwriteGetLocale(() => text.locale);
    at('2028-01-15');
  });

  afterEach(() => {
    overwriteGetLocale(() => 'pt-BR');
    vi.unstubAllEnvs();
  });

  it.each([
    12, 24,
  ])('the turn-off confirm names the %i months of the setting', async (periodMonths) => {
    stored.dataRetention = retention({ periodMonths });
    open();
    const asked = await askIt();

    expect(asked).toHaveTextContent(text.turnOff(periodMonths));
    expect(asked).not.toHaveTextContent(text.promise);
  });

  // The day is the Church's: a browser in another zone reads the same one.
  it.each([
    'Pacific/Honolulu',
    'Pacific/Kiritimati',
  ])('names the deletion day before the first warning, with the browser in %s', async (browserZone) => {
    vi.stubEnv('TZ', browserZone);
    off();
    open();

    expect(await row()).toHaveTextContent(text.short.kept('02/03/2028'));
    const item = await openDetails(text.name);
    expect(within(item).queryByRole('status')).toBeNull();
    expect(item).toHaveTextContent(text.off('02/03/2028'));
    expect(item).not.toHaveTextContent(text.promise);
  });

  it('names the later day once a longer period dropped the warnings', async () => {
    at('2028-02-15');
    off({ periodMonths: 24, deletionOn: '2029-03-02' });
    open();

    expect(await row()).toHaveTextContent(text.short.kept('02/03/2029'));
    const item = await openDetails(text.name);
    expect(item).toHaveTextContent(text.off('02/03/2029'));
    expect(item).not.toHaveTextContent('02/03/2028');
  });

  // The told day is the Church's calendar day: a browser west or east of it
  // reads the same one. The same read holds while retention is paused.
  it.each([
    'Pacific/Honolulu',
    'Pacific/Kiritimati',
  ])('names the told day, with the browser in %s', async (browserZone) => {
    vi.stubEnv('TZ', browserZone);
    off({ toldDeletionOn: TOLD });
    open();

    expect(await row()).toHaveTextContent(text.short.told);
    const item = await openDetails(text.name);
    expect(within(item).getByRole('status')).toHaveTextContent(text.told);
    expect(item).not.toHaveTextContent(text.off('02/03/2028'));
  });

  it('keeps what comes back on the turn-on confirm before the day', async () => {
    at('2028-03-01');
    off({ toldDeletionOn: TOLD });
    open();

    expect(await askIt()).toHaveTextContent(text.comesBack);
  });

  it('an open page checks a told day every minute: the open turn-on window then says it starts empty', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    at('2028-03-01');
    off({ toldDeletionOn: TOLD });
    open();
    const asked = await askIt();
    expect(asked).toHaveTextContent(text.comesBack);

    // Deleted on its day while the page stays open, the change still unconfirmed.
    off({ deletedOn: TOLD });
    await act(() => vi.advanceTimersByTimeAsync(MINUTE_MS + 1000));

    await waitFor(() => expect(asked).toHaveTextContent(text.startsEmpty));
    expect(asked).not.toHaveTextContent(text.comesBack);
  });

  it('says the data is gone after the deletion, and nothing about keeping it', async () => {
    off({ deletedOn: TOLD });
    open();

    expect(await row()).toHaveTextContent(text.short.deleted);
    const item = await openDetails(text.name);
    expect(item).toHaveTextContent(text.deleted);
    expect(item).not.toHaveTextContent(text.off('02/03/2028'));
    expect(item).not.toHaveTextContent(text.told);
    expect(item).not.toHaveTextContent(text.promise);
  });

  it('says on the turn-on confirm after the deletion that it starts empty, with no Trial', async () => {
    at('2028-04-10');
    off({ deletedOn: TOLD });
    open();
    const item = await askIt();

    expect(item).toHaveTextContent(text.startsEmpty);
    expect(item).not.toHaveTextContent(text.comesBack);
    expect(item).not.toHaveTextContent(/30 dias grátis|30 days free/);
  });

  it.each([
    ['a Bill is overdue', () => (turnOnBlocked = true)],
    ['there is no price', () => (stored.listPriceReais = null)],
  ])('asks for no turn-on of the reader while %s refuses it', async (_, refuse) => {
    off({ toldDeletionOn: TOLD });
    refuse();
    open();

    expect(await row()).toHaveTextContent(text.short.refused);
    expect(await row()).not.toHaveTextContent(text.short.told);
    const item = await openDetails(text.name);
    expect(item).toHaveTextContent(text.refused);
    expect(item).not.toHaveTextContent(text.told);
  });

  it('says only that the data is gone while a Bill is overdue', async () => {
    off({ deletedOn: TOLD });
    turnOnBlocked = true;
    open();

    expect(await row()).toHaveTextContent(text.short.deleted);
    const item = await openDetails(text.name);
    expect(item).toHaveTextContent(text.deleted);
    expect(item).not.toHaveTextContent(text.refused);
  });

  it('promises nothing where the Module has no retention', async () => {
    off();
    stored.dataRetention = null;
    open();

    expect(await row()).not.toHaveTextContent(text.retention);
    const asked = await askIt();
    expect(asked).toHaveTextContent(text.first);
    expect(asked).not.toHaveTextContent(text.comesBack);
  });

  it('adds no retention sentence to the turn-off confirm with none', async () => {
    stored.dataRetention = null;
    open();
    const item = await askIt();

    expect(item).not.toHaveTextContent(text.retention);
    expect(item).not.toHaveTextContent(text.promise);
  });
});

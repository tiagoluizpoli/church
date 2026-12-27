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

type Stored = Omit<GetChurchModules200['modules'][number], 'module'>;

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
    totalCentavos: lines.reduce((sum, line) => sum + line.amountCentavos, 0),
  };
};

/** A Bill is overdue: no Module turns on until it is paid. */
let turnOnBlocked: boolean;
let standingReads: number;

const answer = (): GetChurchModules200 => ({
  ...range,
  modules: [{ module: 'scheduling', ...stored }],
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
const UNSAVED = 'Mudança não salva';
const CONFIRM_ONE = 'Confirmar 1 mudança';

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

  it("shows an Admin the Modules, the Church's count and Range, each list price and what is always included", async () => {
    open();

    expect(await theSwitch()).toBeChecked();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Módulos' }),
    ).toHaveFocus();
    expect(screen.getByTestId('modules-range-chip')).toHaveTextContent(
      'Faixa151 a 500 membros',
    );
    expect(screen.getByTestId('modules-count-chip')).toHaveTextContent(
      'Maior número de membros neste mês212',
    );
    expect(screen.getByText('R$ 99/mês')).toBeVisible();
    expect(
      screen.getByRole('region', { name: 'Sempre incluído, sem custo' }),
    ).toHaveTextContent('Eventos, ciclos e modelos de evento');
  });

  it.each([
    [
      'pt-BR',
      'A faixa define o preço dos módulos. O número de membros só baixa no dia 1º, mesmo que a lista de pessoas diminua antes.',
    ],
    [
      'en',
      'The range sets the price of the modules. The member count only goes down on the 1st, even if the people list gets shorter before.',
    ],
  ] as const)('says under the count why it can be higher than the people list, in %s (#2007)', async (locale, note) => {
    overwriteGetLocale(() => locale);
    open();

    expect(await screen.findByTestId('modules-count-chip')).toBeVisible();
    expect(screen.getByTestId('modules-count-note')).toHaveTextContent(note);
  });

  it.each([
    [
      { memberCount: 1, memberRange: { from: 0, upTo: 150 } },
      'até 150 membros',
      '1',
    ],
    [
      { memberCount: 1200, memberRange: { from: 1001, upTo: 2000 } },
      '1.001 a 2.000 membros',
      '1.200',
    ],
    [
      { memberCount: 5001, memberRange: { from: 5001, upTo: null } },
      'acima de 5.000 membros',
      '5.001',
    ],
  ])('names the Range of %o', async (given, rangeValue, countValue) => {
    range = given;
    open();

    const rangeChip = await screen.findByTestId('modules-range-chip');
    expect(within(rangeChip).getByText(rangeValue)).toBeVisible();
    const countChip = screen.getByTestId('modules-count-chip');
    expect(within(countChip).getByText(countValue)).toBeVisible();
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
    await flip();

    const accept = screen.getByRole('checkbox', { name: ACCEPT });
    expect(accept).not.toBeChecked();
    expect(button(CONFIRM_ONE)).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(button(CONFIRM_ONE));
    expect(saved).toEqual([]);

    await userEvent.click(accept);
    expect(button(CONFIRM_ONE)).toHaveAttribute('aria-disabled', 'false');
    await userEvent.click(button(CONFIRM_ONE));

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

  it('tells an Admin the Owner must accept them, and Confirm turns nothing on', async () => {
    terms = {
      version: '1',
      isAccepted: false,
      mayAccept: false,
      announced: null,
    };
    open();
    await flip();

    expect(screen.queryByRole('checkbox')).toBeNull();
    // Said once, in the alert that stays; Confirm points at it.
    expect(document.body.textContent?.split(OWNER_NEEDED)).toHaveLength(2);
    expect(button(CONFIRM_ONE)).toHaveAccessibleDescription(OWNER_NEEDED);
    expect(button(CONFIRM_ONE)).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(button(CONFIRM_ONE));
    expect(saved).toEqual([]);
  });

  it('asks nothing to turn off a Module already on', async () => {
    stored = { ...stored, isOn: true };
    open();
    await flip();

    expect(screen.queryByRole('checkbox')).toBeNull();
    await userEvent.click(button(CONFIRM_ONE));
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
    await flip();

    expect(screen.queryByRole('status', { name: ALERT })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(button(CONFIRM_ONE)).toHaveAttribute('aria-disabled', 'false');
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
    await flip();
    await userEvent.click(screen.getByRole('checkbox', { name: ACCEPT }));
    await userEvent.click(button(CONFIRM_ONE));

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
    expect(screen.queryByText(UNSAVED)).toBeNull();
    expect(saved).toEqual([]);
  });

  it('can still be turned off while on', async () => {
    stored = { ...stored, isOn: true, listPriceReais: null };
    open();
    await flip();
    await userEvent.click(button(CONFIRM_ONE));

    await waitFor(() =>
      expect(saved).toEqual([
        { changes: [{ module: 'scheduling', isOn: false }] },
      ]),
    );
  });

  it('drops a turn-on whose price went away before the save, and says so', async () => {
    stored = { ...stored, isOn: false, listPriceReais: 99 };
    open();
    await flip();
    stored.listPriceReais = null;
    await userEvent.click(button(CONFIRM_ONE));

    expect(
      await screen.findByText('Este módulo ainda não tem preço.'),
    ).toBeVisible();
    expect(await theSwitch()).not.toBeChecked();
    expect(screen.queryByText(UNSAVED)).toBeNull();
  });
});

describe("a flipped row and the Module's Trial", () => {
  /** 23:30 on 21/12 in São Paulo, already 22/12 in UTC. */
  const NIGHT = '2026-12-22T02:30:00.000Z';
  const trialTo = (lastDay: string) => ({
    trial: { startedAt: '2026-12-01T12:00:00.000Z', lastDay },
    chargeableFrom: '2027-01-20',
  });
  const rowText = async () => {
    await flip();
    return screen.getByRole('listitem', { name: NAME });
  };

  beforeEach(() => {
    setTestClock({ instant: parseInstant({ value: NIGHT }) });
  });

  it("on, never tried: 30 free days to the Church's day 29 days on, then the price", async () => {
    stored = { ...stored, isOn: false };
    open();

    expect(await rowText()).toHaveTextContent(
      '30 dias grátis, até 19/01. Depois, R$ 99/mês.',
    );
  });

  it('on again inside its Trial: free to its last day', async () => {
    stored = { ...stored, isOn: false, ...trialTo('2027-01-19') };
    open();

    const row = await rowText();
    expect(row).toHaveTextContent(
      'Volta no período de teste: grátis até 19/01.',
    );
    expect(row).not.toHaveTextContent('30 dias grátis');
  });

  it('on again on its last day is still inside it', async () => {
    stored = { ...stored, isOn: false, ...trialTo('2026-12-21') };
    open();

    expect(await rowText()).toHaveTextContent(
      'Volta no período de teste: grátis até 21/12.',
    );
  });

  it('on again after its Trial: charged from now, pro-rated', async () => {
    stored = { ...stored, isOn: false, ...trialTo('2026-12-20') };
    open();

    const row = await rowText();
    expect(row).toHaveTextContent(
      'Passa a ser cobrado a R$ 99/mês, mais um valor proporcional aos dias que faltam deste mês.',
    );
    expect(row).not.toHaveTextContent('grátis');
    // An Admin sees list prices only, never the Church's own money.
    expect(row).not.toHaveTextContent('R$ 41,50');
  });

  it('on again after its Trial: who sees bills reads the pro-rated amount too', async () => {
    caller = { isChurchAdmin: true, seesBills: true };
    stored = { ...stored, isOn: false, ...trialTo('2026-12-20') };
    open();

    expect(await rowText()).toHaveTextContent(
      'Passa a ser cobrado a R$ 99/mês, mais um valor proporcional aos dias que faltam deste mês: R$ 41,50.',
    );
  });

  it('off inside its Trial: at once, and the Trial keeps counting', async () => {
    stored = { ...stored, ...trialTo('2027-01-19') };
    open();

    const row = await rowText();
    expect(row).toHaveTextContent(
      'Desliga agora. O período de teste continua contando até 19/01, mesmo com o módulo desligado.',
    );
    expect(row).toHaveTextContent(
      'Os dados da escala ficam guardados por 12 meses e depois são apagados. Ao ligar antes disso, volta tudo.',
    );
  });

  it('off on the last day of its Trial: says so, with no day still to count', async () => {
    stored = { ...stored, ...trialTo('2026-12-21') };
    open();

    const row = await rowText();
    expect(row).toHaveTextContent(
      'Desliga agora. Hoje é o último dia do período de teste.',
    );
    expect(row).not.toHaveTextContent('continua contando');
  });

  it.each([
    [
      '2027-06-30',
      'Desliga agora. A cortesia da igreja vale até 30/06/2027, mesmo com o módulo desligado.',
    ],
    [
      null,
      'Desliga agora. A cortesia da igreja continua, mesmo com o módulo desligado.',
    ],
  ])('off inside its Trial under a Courtesy to %s: speaks of the Courtesy', async (courtesyDay, said) => {
    stored = {
      ...stored,
      ...trialTo('2027-01-19'),
      free: { lastDay: courtesyDay },
    };
    open();

    const row = await rowText();
    expect(row).toHaveTextContent(said);
    expect(row).not.toHaveTextContent('período de teste');
  });

  it('off inside its Trial while locked: the Trial still counts, with nothing about turning on', async () => {
    stored = { ...stored, ...trialTo('2027-01-19'), locked: true };
    open();

    expect(await rowText()).toHaveTextContent(
      'O período de teste continua contando até 19/01, mesmo com o módulo desligado.',
    );
  });

  it('off after its Trial: it keeps working to the end of the paid month', async () => {
    stored = { ...stored, ...trialTo('2026-12-20') };
    open();

    const row = await rowText();
    expect(row).toHaveTextContent(
      'Continua funcionando até 31/12 e desliga no fim do mês pago. Sem reembolso.',
    );
    expect(row).not.toHaveTextContent('Desliga agora');
    expect(row).not.toHaveTextContent('teste');
  });

  it("off after its Trial late on a month's last day: that month, in the Church's day", async () => {
    // 23:30 on 31/12 in São Paulo, already 01/01 in UTC.
    setTestClock({
      instant: parseInstant({ value: '2027-01-01T02:30:00.000Z' }),
    });
    stored = { ...stored, ...trialTo('2026-12-20') };
    open();

    expect(await rowText()).toHaveTextContent('Continua funcionando até 31/12');
  });

  it('off after its Trial while locked: it stays read-only, with nothing about a paid month', async () => {
    stored = { ...stored, ...trialTo('2026-12-20'), locked: true };
    open();

    const row = await rowText();
    expect(row).toHaveTextContent(
      'Continua só para leitura até 31/12 e desliga no fim do mês.',
    );
    expect(row).not.toHaveTextContent('mês pago');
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
    ).toHaveTextContent('Desliga em 01/01. Até lá, continua só para leitura.');
  });

  it('never tried: says what it costs before the flip too', async () => {
    stored = { ...stored, isOn: false };
    open();

    expect(
      await screen.findByRole('listitem', { name: NAME }),
    ).toHaveTextContent('30 dias grátis, até 19/01. Depois, R$ 99/mês.');
  });

  it('on inside its Trial: an Admin, who has no next Bill beside it, reads until when it is free', async () => {
    stored = { ...stored, ...trialTo('2027-01-19') };
    open();

    expect(
      await screen.findByRole('listitem', { name: NAME }),
    ).toHaveTextContent(
      'Em período de teste: grátis até 19/01. Depois, R$ 99/mês.',
    );
  });

  it('on inside its Trial: who sees the next Bill reads it there, not twice', async () => {
    caller = { isChurchAdmin: true, seesBills: true };
    stored = { ...stored, ...trialTo('2027-01-19') };
    open();
    await screen.findByText('Total');

    expect(
      screen.queryByText('Em período de teste', { exact: false }),
    ).toBeNull();
  });

  it('on after its Trial: says nothing more of it', async () => {
    stored = { ...stored, ...trialTo('2026-12-20') };
    open();
    await theSwitch();

    expect(
      screen.queryByText('Em período de teste', { exact: false }),
    ).toBeNull();
  });

  it('off inside its Trial, nothing flipped: says nothing of it', async () => {
    stored = { ...stored, isOn: false, ...trialTo('2027-01-19') };
    open();
    await theSwitch();

    expect(screen.queryByText('grátis', { exact: false })).toBeNull();
  });
});

describe('an unsaved change', () => {
  it('turning off applies nothing, says what it means and names each Open Cycle', async () => {
    open();
    await flip();

    expect(await theSwitch()).not.toBeChecked();
    const row = screen.getByRole('listitem', { name: NAME });
    expect(within(row).getByText(UNSAVED)).toBeVisible();
    expect(row).toHaveTextContent(
      'Os eventos, os ciclos e as datas continuam; só deixa de aparecer quem serve, onde e quando. Os dados da escala ficam guardados por 12 meses e depois são apagados. Ao ligar antes disso, volta tudo.',
    );
    expect(row).toHaveTextContent(
      'As pessoas deixam de ver as escalas destes ciclos, que continuam abertos:',
    );
    expect(row).toHaveTextContent('Dezembro 2026, com datas até 31/12/2026');
    expect(row).toHaveTextContent('Novembro 2026, com datas até 30/11/2026');
    expect(button(CONFIRM_ONE)).toBeEnabled();
    expect(saved).toEqual([]);
  });

  it('turning on says what comes back, and names no Cycle', async () => {
    stored.isOn = false;
    open();
    await flip();

    const row = screen.getByRole('listitem', { name: NAME });
    expect(within(row).getByText(UNSAVED)).toBeVisible();
    expect(row).toHaveTextContent('Volta tudo o que estava guardado.');
    expect(row).not.toHaveTextContent('Todos os ministérios começam');
    expect(row).not.toHaveTextContent('Dezembro 2026');
  });

  it('turning on for the first time says every Ministry starts serving, and promises nothing back', async () => {
    stored = { ...stored, isOn: false, dataRetention: null };
    open();
    await flip();

    const row = screen.getByRole('listitem', { name: NAME });
    expect(row).toHaveTextContent(
      'Todos os ministérios começam atuando na escala. Para tirar um, abra as Configurações dele.',
    );
    expect(row).not.toHaveTextContent('guardado');
  });

  it('is gone with Desfazer, and by flipping back', async () => {
    open();
    await flip();
    await userEvent.click(button('Desfazer'));
    expect(await theSwitch()).toBeChecked();
    expect(screen.queryByText(UNSAVED)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull();
    expect(button('Confirmar mudanças')).toHaveFocus();

    await flip();
    await flip();
    expect(screen.queryByText(UNSAVED)).toBeNull();
    await userEvent.click(button('Confirmar mudanças'));
    expect(saved).toEqual([]);
  });

  it('asks before leaving the page, and not once undone', async () => {
    const { router } = open();
    await flip();
    void router.navigate({ to: '/app/notifications' });
    const question = await screen.findByRole('alertdialog', {
      name: 'Sair sem salvar?',
    });
    expect(question).toHaveTextContent(
      'As mudanças nos módulos que você ainda não confirmou serão perdidas.',
    );
    await userEvent.click(button('Continuar editando'));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByText(UNSAVED)).toBeVisible();

    await userEvent.click(button('Desfazer'));
    await act(() => router.navigate({ to: '/app/notifications' }));
    expect(router.state.location.pathname).toBe('/app/notifications');
  });

  it('survives a check that changes nothing', async () => {
    open();
    await flip();
    returnToTab();
    await waitFor(() => expect(reads).toBe(2));

    expect(await theSwitch()).not.toBeChecked();
    expect(screen.getByText(UNSAVED)).toBeVisible();
  });

  it('gives way, saying so, when another Admin already made it, and never comes back', async () => {
    open();
    await flip();
    stored.isOn = false;
    returnToTab();

    expect(
      await screen.findByText(
        'Essa mudança já tinha sido feita. É assim que está agora.',
      ),
    ).toBeVisible();
    expect(await theSwitch()).not.toBeChecked();
    expect(screen.queryByText(UNSAVED)).toBeNull();

    stored.isOn = true;
    returnToTab();
    await waitFor(async () => expect(await theSwitch()).toBeChecked());
    expect(screen.queryByText(UNSAVED)).toBeNull();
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
    await userEvent.click(button('Cancelar desligamento'));

    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(screen.getByText('Desligando')).toBeVisible();
  });
});

describe('confirming', () => {
  it("turns off at once, and the person's own pages follow with no reload", async () => {
    queryClient.setQueryData(CHURCH_OPTIONS_KEY, { churches: [] });
    const { router } = open();
    await flip();
    expect(accessHasScheduling).toBe(true);
    await userEvent.click(button(CONFIRM_ONE));

    expect(await screen.findByText('Desligada')).toBeVisible();
    // Before going anywhere: opening another page would read it again by itself.
    await waitFor(() => expect(accessHasScheduling).toBe(false));
    expect(queryClient.getQueryState(CHURCH_OPTIONS_KEY)?.isInvalidated).toBe(
      true,
    );
    expect(saved).toEqual([
      { changes: [{ module: 'scheduling', isOn: false }] },
    ]);
    expect(await theSwitch()).not.toBeChecked();
    expect(screen.queryByText(UNSAVED)).toBeNull();
    expect(await screen.findByText('Mudanças salvas')).toBeVisible();

    await act(() => router.navigate({ to: '/app/availability' }));
    expect(
      await screen.findByRole('heading', { name: m.scheduling_off_title() }),
    ).toBeVisible();
    await userEvent.click(screen.getByRole('link', { name: 'Abrir Módulos' }));

    await flip();
    await userEvent.click(button(CONFIRM_ONE));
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

  it("shows the server's answer, not the draft", async () => {
    open();
    await flip();
    mswServer.use(http.patch(MODULES, () => HttpResponse.json(answer())));
    await userEvent.click(button(CONFIRM_ONE));

    await waitFor(() => expect(screen.queryByText(UNSAVED)).toBeNull());
    expect(await theSwitch()).toBeChecked();
  });

  it('gives no error when another Admin already turned it off', async () => {
    open();
    await flip();
    stored.isOn = false;
    await userEvent.click(button(CONFIRM_ONE));

    expect(await screen.findByText('Desligada')).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the draft and says so when the save fails', async () => {
    open();
    await flip();
    mswServer.use(
      http.patch(MODULES, () =>
        HttpResponse.json({ error: 'BOOM', message: 'x' }, { status: 500 }),
      ),
    );
    await userEvent.click(button(CONFIRM_ONE));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível salvar. Tente novamente.',
    );
    expect(screen.getByText(UNSAVED)).toBeVisible();
    expect(button(CONFIRM_ONE)).toHaveFocus();
  });

  it('is not undone by a check that left before the save', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    open();
    await flip();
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
    await userEvent.click(button(CONFIRM_ONE));
    expect(await screen.findByText('Desligada')).toBeVisible();
    release();
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(await theSwitch()).not.toBeChecked();
    expect(screen.queryByText(UNSAVED)).toBeNull();
  });
});

describe('a turn-off that waits', () => {
  beforeEach(() => {
    running = true;
  });

  it('says the latest time in the Church time zone, and only Cancelar cancels it', async () => {
    open();
    await flip();
    await userEvent.click(button(CONFIRM_ONE));

    const row = screen.getByRole('listitem', { name: NAME });
    expect(await within(row).findByText('Desligando')).toBeVisible();
    expect(row).toHaveTextContent(
      'o mais tardar em 20/12/2026 19:00, no horário da igreja',
    );
    expect(await theSwitch()).toBeChecked();
    expect(screen.queryByText('Mudanças salvas')).toBeNull();
    await flip();
    expect(await theSwitch()).toBeChecked();
    expect(screen.queryByText(UNSAVED)).toBeNull();
    expect(screen.queryByText(/já tinha sido feita/)).toBeNull();
    expect(cancels).toBe(0);

    await userEvent.click(button('Cancelar desligamento'));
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

  it("waiting for the month's end: says the day it turns off, and Cancelar cancels it", async () => {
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
    expect(row).toHaveTextContent(
      'Desliga em 01/01. Até lá, continua funcionando.',
    );
    expect(row).not.toHaveTextContent('Há um evento acontecendo agora');
    await userEvent.click(button('Cancelar desligamento'));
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
    expect(row).toHaveTextContent(
      'o mais tardar em 02/01/2027 00:00, no horário da igreja',
    );
    expect(row).not.toHaveTextContent('Desliga em');
  });

  it('a cancel that comes too late says it is already off, shows it off and never turns it on', async () => {
    stored.turningOff = WAITING;
    open();
    await screen.findByText('Desligando');
    stored = { ...stored, isOn: false, turningOff: null, listPriceReais: 99 };
    await userEvent.click(button('Cancelar desligamento'));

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
    await userEvent.click(button('Cancelar desligamento'));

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
    await userEvent.click(button('Cancelar desligamento'));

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
    await flip();
    await noStep();
    expect(setupReads).toBe(0);

    await userEvent.click(button(CONFIRM_ONE));

    expect(await link()).toBeVisible();
  });

  it('says nothing to a Church that already opened a Cycle', async () => {
    open();

    await waitFor(() => expect(setupReads).toBe(1));
    await theSwitch();
    await noStep();
  });

  it('gives way to an unsaved turn-off', async () => {
    setupProgress = { ...setupProgress, hasEverOpenedCycle: false };
    open();
    await link();
    await flip();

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

describe('the next Bill', () => {
  const OWNER = { isChurchAdmin: true, seesBills: true };
  const panel = () => screen.findByRole('region', { name: 'Próxima fatura' });
  const total = (region: HTMLElement) =>
    within(region).getByText('Total').parentElement as HTMLElement;

  it('shows who sees bills the Bill issued on the 1st, beside the list', async () => {
    caller = OWNER;
    open();

    const region = await panel();
    await within(region).findByText('Emitida em 01/01 · vence em 10/01');
    expect(region).toHaveTextContent(
      'Escala de voluntáriosJaneiro 2027, mês inteiroR$ 99,00',
    );
    expect(total(region)).toHaveTextContent('TotalR$ 99,00');
    expect(region).toHaveTextContent(
      'A faixa ainda pode mudar até o dia 1º, e o total com ela.',
    );
    // The chips above say the Range and the count (#2038).
    expect(region).not.toHaveTextContent(/151|212/);
    expect(previews).toEqual([{ changes: [] }]);
  });

  it('is not there for an Admin without bills, and nothing asks for it', async () => {
    open();

    expect(await theSwitch()).toBeChecked();
    expect(screen.queryByRole('region', { name: 'Próxima fatura' })).toBeNull();
    expect(previews).toEqual([]);
  });

  it('follows a flipped switch line by line, striking the total as it stands', async () => {
    caller = OWNER;
    open();
    const region = await panel();
    await waitFor(() =>
      expect(total(region)).toHaveTextContent('TotalR$ 99,00'),
    );

    await flip();

    await waitFor(() =>
      expect(total(region)).toHaveTextContent(
        'TotalAntes: R$ 99,00Nada a pagar',
      ),
    );
    expect(within(region).getByText('Antes:').closest('s')).toHaveTextContent(
      'R$ 99,00',
    );
    expect(region).toHaveTextContent('Com as mudanças não salvas');
    expect(region).not.toHaveTextContent('mês inteiro');
    expect(previews).toContainEqual({
      changes: [{ module: 'scheduling', isOn: false }],
    });

    await userEvent.click(button(m.church_modules_undo()));

    await waitFor(() =>
      expect(total(region)).toHaveTextContent('TotalR$ 99,00'),
    );
    expect(region.querySelector('s')).toBeNull();
  });

  it('turning on again after the Trial adds the rest of this month', async () => {
    caller = OWNER;
    stored = {
      ...stored,
      isOn: false,
      trial: { startedAt: '2026-11-01T12:00:00.000Z', lastDay: '2026-11-30' },
      chargeableFrom: '2026-12-01',
    };
    open();
    const region = await panel();
    await within(region).findByText('Nada a pagar');

    await flip();

    await within(region).findByText('19/12 a 31/12, proporcional (13 dias)');
    expect(total(region)).toHaveTextContent(
      'TotalAntes: Nada a pagarR$ 140,50',
    );
  });

  it('says when charging starts for a Module still in its Trial', async () => {
    caller = OWNER;
    mswServer.use(
      http.post(`${MODULES}/next-bill`, () =>
        HttpResponse.json({
          ...billFor({ changes: [] }),
          lines: [],
          notes: [
            {
              module: 'scheduling',
              chargeableFrom: '2027-01-20',
              firstBillOn: '2027-02-01',
            },
          ],
          totalCentavos: 0,
        }),
      ),
    );
    open();

    const region = await panel();
    expect(
      await within(region).findByText(
        'Escala de voluntários está no período de teste até 19/01. A cobrança começa na fatura de 01/02.',
      ),
    ).toBeVisible();
    expect(total(region)).toHaveTextContent('TotalNada a pagar');
  });

  it('names the days a locked Module is charged, up to the day before its Lock (O3)', async () => {
    caller = OWNER;
    // #1809's O3 example: a Trial over on 04/01 and a Lock on 25/01.
    mswServer.use(
      http.post(`${MODULES}/next-bill`, () =>
        HttpResponse.json({
          ...billFor({ changes: [] }),
          issuedOn: '2027-02-01',
          dueOn: '2027-02-10',
          lines: [
            {
              module: 'scheduling',
              kind: 'pro-rated',
              days: 20,
              unitPriceReais: 99,
              amountCentavos: 6387,
              throughDay: '2027-01-24',
            },
          ],
          notes: [{ module: 'scheduling', locked: true }],
          totalCentavos: 6387,
        }),
      ),
    );
    open();

    const region = await panel();
    await within(region).findByText('05/01 a 24/01, proporcional (20 dias)');
    expect(total(region)).toHaveTextContent('TotalR$ 63,87');
  });

  it('says a locked Module stays off the Bill while it is read-only', async () => {
    caller = OWNER;
    mswServer.use(
      http.post(`${MODULES}/next-bill`, () =>
        HttpResponse.json({
          ...billFor({ changes: [] }),
          lines: [],
          notes: [{ module: 'scheduling', locked: true }],
          totalCentavos: 0,
        }),
      ),
    );
    open();

    const region = await panel();
    expect(
      await within(region).findByText(
        'Escala de voluntários fica fora da fatura se ainda estiver só para leitura no dia 1º.',
      ),
    ).toBeVisible();
    expect(total(region)).toHaveTextContent('TotalNada a pagar');
  });

  it('is asked again once a save lands, as the Modules now stand', async () => {
    caller = OWNER;
    open();
    const region = await panel();
    await waitFor(() =>
      expect(total(region)).toHaveTextContent('TotalR$ 99,00'),
    );

    await flip();
    await userEvent.click(button(CONFIRM_ONE));

    await waitFor(() =>
      expect(total(region)).toHaveTextContent('TotalNada a pagar'),
    );
    // Without the read after the save, the Bill as it stood would show again.
    expect(region.querySelector('s')).toBeNull();
  });

  it('is asked again once a cancelled turn-off settles, even a failed one', async () => {
    caller = OWNER;
    stored.turningOff = WAITING;
    mswServer.use(
      http.delete(`${MODULES}/scheduling/turn-off`, () =>
        HttpResponse.json({ error: 'BOOM', message: 'x' }, { status: 500 }),
      ),
    );
    open();
    await panel();
    await waitFor(() => expect(previews).toEqual([{ changes: [] }]));

    await userEvent.click(
      await screen.findByRole('button', { name: 'Cancelar desligamento' }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível cancelar. Tente novamente.',
    );
    await waitFor(() =>
      expect(previews).toEqual([{ changes: [] }, { changes: [] }]),
    );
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
    expect(alert).toHaveTextContent(m.billing_profile_alert_description());
    // Módulos has no Dados de cobrança of its own: the alert links to Faturamento.
    expect(
      within(alert).getByRole('link', { name: 'Abrir Faturamento' }),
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

    await flip();
    await userEvent.click(button(CONFIRM_ONE));

    expect(await screen.findByRole('status', { name: ALERT })).toBeVisible();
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

  it('turning off says to who sees the bills that the debt stays, and calls no month paid', async () => {
    stored = {
      ...stored,
      isOn: true,
      trial: { startedAt: '2026-11-01T12:00:00.000Z', lastDay: '2026-11-30' },
    };
    caller = { isChurchAdmin: true, seesBills: true };
    open();
    await flip();

    const row = await screen.findByRole('listitem', { name: NAME });
    expect(row).toHaveTextContent(
      'Desligar não cancela a fatura atrasada: ela continua em aberto.',
    );
    expect(row).not.toHaveTextContent('mês pago');
  });

  it('turning off tells an Admin no word about the debt', async () => {
    stored = {
      ...stored,
      isOn: true,
      listPriceReais: null,
      trial: { startedAt: '2026-11-01T12:00:00.000Z', lastDay: '2026-11-30' },
    };
    open();
    await flip();

    const row = await screen.findByRole('listitem', { name: NAME });
    expect(row).toHaveTextContent('desliga no fim do mês.');
    expect(row).not.toHaveTextContent(/fatura|mês pago|cobran/i);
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
  it('says when it applies and offers no cancel', async () => {
    stored.locked = true;
    stored.turningOff = { ...WAITING, kind: 'automatic' };
    open();

    const row = await screen.findByRole('listitem', { name: NAME });
    expect(await within(row).findByText('Desligando')).toBeVisible();
    expect(row).toHaveTextContent(
      m.church_modules_scheduling_automatic_waiting({
        time: '20/12/2026 19:00',
      }),
    );
    expect(
      screen.queryByRole('button', {
        name: m.church_modules_cancel_turn_off(),
      }),
    ).toBeNull();
  });
});

describe('under a Courtesy (spec #1554, section 8)', () => {
  const OWNER = { isChurchAdmin: true, seesBills: true };
  const chip = () => screen.queryByTestId('modules-courtesy-chip');
  const row = async () => {
    await theSwitch();
    return screen.getByRole('listitem', { name: NAME });
  };
  let billingReads: number;
  /** The Courtesy in force, as `getBilling` answers it. */
  let courtesy: GetBilling200['courtesy'];

  beforeEach(() => {
    billingReads = 0;
    courtesy = { until: '2027-06-30', endingNoticeSent: false };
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
      http.get(`${API}/billing`, () => {
        billingReads += 1;
        return HttpResponse.json({ courtesy });
      }),
    );
  });

  it('shows who sees bills the chip and "Sem fatura" beside the list', async () => {
    caller = OWNER;
    open();

    expect(
      await screen.findByTestId('modules-courtesy-chip'),
    ).toHaveTextContent('Cortesia até30/06/2027');
    const region = await screen.findByRole('region', {
      name: m.next_bill_title(),
    });
    expect(
      await within(region).findByText('Sem fatura durante a cortesia'),
    ).toBeVisible();
    expect(region).not.toHaveTextContent('Total');
  });

  it('speaks of no paid month on the turn-off row, to an Admin too', async () => {
    stored = {
      ...stored,
      isOn: true,
      trial: { startedAt: '2026-12-01T12:00:00.000Z', lastDay: '2026-12-20' },
      chargeableFrom: '2027-01-20',
    };
    open();
    await flip();

    const flipped = await row();
    expect(flipped).toHaveTextContent(
      'Continua funcionando até 31/12 e desliga no fim do mês.',
    );
    expect(flipped).not.toHaveTextContent(/pago|reembolso/);
  });

  it('shows an Admin only the turn-on row, and asks for no money', async () => {
    open();

    expect(await row()).toHaveTextContent(
      'Sem custo até 30/06/2027. Depois, R$ 99/mês.',
    );
    expect(chip()).toBeNull();
    expect(
      screen.queryByRole('region', { name: m.next_bill_title() }),
    ).toBeNull();
    expect(previews).toEqual([]);
    expect([billingReads, profileReads, standingReads]).toEqual([0, 0, 0]);
  });

  it('never says "teste" on the flipped row', async () => {
    open();
    await flip();

    const item = await row();
    expect(item).toHaveTextContent(
      'Sem custo até 30/06/2027. Depois, R$ 99/mês.',
    );
    expect(item).not.toHaveTextContent('teste');
    expect(item).not.toHaveTextContent('grátis');
  });

  it("says the cost in the switch's description, before and after Space", async () => {
    const cost = /Sem custo até 30\/06\/2027\. Depois, R\$\s99\/mês\./;
    open();
    const toggle = await theSwitch();
    expect(toggle).toHaveAccessibleDescription(cost);

    toggle.focus();
    await userEvent.keyboard(' ');

    expect(toggle).toBeChecked();
    expect(toggle).toHaveAccessibleDescription(cost);
  });

  it('names no day or price while open-ended', async () => {
    caller = OWNER;
    stored = { ...stored, free: { lastDay: null } };
    courtesy = { until: null, endingNoticeSent: false };
    open();

    expect(await row()).toHaveTextContent('Sem custo durante a cortesia.');
    expect(
      await screen.findByTestId('modules-courtesy-chip'),
    ).toHaveTextContent(/^Cortesia$/);
  });

  it('keeps the row quiet while an overdue Bill blocks turning on', async () => {
    turnOnBlocked = true;
    open();

    expect(await row()).not.toHaveTextContent('Sem custo');
  });

  it('says it in English', async () => {
    overwriteGetLocale(() => 'en');
    caller = OWNER;
    open();

    expect(
      await screen.findByText('No cost until 30/06/2027. Then R$99/month.'),
    ).toBeVisible();
    expect(
      await screen.findByTestId('modules-courtesy-chip'),
    ).toHaveTextContent('Courtesy until30/06/2027');
    expect(
      await screen.findByText('No bill during the courtesy'),
    ).toBeVisible();
  });

  it.each([
    { isOn: true, text: 'Continua funcionando até 31/12' },
    { isOn: false, text: 'Sem custo até 31/12/2026. Depois, R$ 99/mês.' },
  ])('speaks of no money to the end of a month the ended Courtesy freed, with no chip (on: $isOn)', async ({
    isOn,
    text,
  }) => {
    caller = OWNER;
    courtesy = null;
    stored = {
      ...stored,
      isOn,
      trial: { startedAt: '2026-10-01T12:00:00.000Z', lastDay: '2026-10-30' },
      chargeableFrom: '2026-10-31',
      free: { lastDay: '2026-12-31' },
    };
    open();
    await flip();

    const item = await row();
    expect(item).toHaveTextContent(text);
    expect(item).not.toHaveTextContent(/pago|reembolso|proporcional/);
    await waitFor(() => expect(billingReads).toBe(1));
    expect(chip()).toBeNull();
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

    await screen.findByText('Total');
    expect(chip()).toBeNull();
    expect(await row()).not.toHaveTextContent('Sem custo');
    expect(screen.queryByText('Sem fatura durante a cortesia')).toBeNull();
    expect(billingReads).toBe(0);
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
    told: 'Os dados da Escala de voluntários serão apagados em 02/03/2028. Ligue o módulo antes dessa data para mantê-los.',
    refused:
      'Os dados da Escala de voluntários serão apagados em 02/03/2028. Para mantê-los, o módulo precisa ser ligado antes dessa data.',
    deleted: 'Os dados da Escala de voluntários foram apagados em 02/03/2028.',
    startsEmpty:
      'Os dados deste módulo foram apagados em 02/03/2028. Ele começa vazio: todos os ministérios voltam a atuar na escala, com tempo de preparo e de encerramento 0.',
    comesBack: 'Volta tudo o que estava guardado.',
    first:
      'Todos os ministérios começam atuando na escala. Para tirar um, abra as Configurações dele.',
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
    told: 'Volunteer Scheduling data will be deleted on 02/03/2028. Turn the module on before that date to keep it.',
    refused:
      'Volunteer Scheduling data will be deleted on 02/03/2028. To keep it, the module has to be turned on before then.',
    deleted: 'Volunteer Scheduling data was deleted on 02/03/2028.',
    startsEmpty:
      "This module's data was deleted on 02/03/2028. It starts empty: every Ministry serves in scheduling again, with Prep and Wrap-up times of 0.",
    comesBack: 'Everything that was kept comes back.',
    first:
      'Every Ministry starts out serving in scheduling. To take one out, open its Settings.',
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
  const flipIt = async () =>
    userEvent.click(await screen.findByRole('switch', { name: text.name }));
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
    await flipIt();

    expect(await row()).toHaveTextContent(text.turnOff(periodMonths));
    expect(await row()).not.toHaveTextContent(text.promise);
  });

  // The day is the Church's: a browser in another zone reads the same one.
  it.each([
    'Pacific/Honolulu',
    'Pacific/Kiritimati',
  ])('names the deletion day before the first warning, with the browser in %s', async (browserZone) => {
    vi.stubEnv('TZ', browserZone);
    off();
    open();

    const item = await row();
    expect(within(item).queryByRole('status')).toBeNull();
    expect(item).toHaveTextContent(text.off('02/03/2028'));
    expect(item).not.toHaveTextContent(text.promise);
  });

  it('names the later day once a longer period dropped the warnings', async () => {
    at('2028-02-15');
    off({ periodMonths: 24, deletionOn: '2029-03-02' });
    open();

    const item = await row();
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

    const item = await row();
    expect(within(item).getByRole('status')).toHaveTextContent(text.told);
    expect(item).not.toHaveTextContent(text.off('02/03/2028'));
  });

  it('keeps what comes back on the turn-on confirm before the day', async () => {
    at('2028-03-01');
    off({ toldDeletionOn: TOLD });
    open();
    await flipIt();

    expect(await row()).toHaveTextContent(text.comesBack);
  });

  it('an open page checks a told day every minute: the unsaved turn-on then says it starts empty', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    at('2028-03-01');
    off({ toldDeletionOn: TOLD });
    open();
    await flipIt();
    expect(await row()).toHaveTextContent(text.comesBack);

    // Deleted on its day while the page stays open, the change still unsaved.
    off({ deletedOn: TOLD });
    await act(() => vi.advanceTimersByTimeAsync(MINUTE_MS + 1000));

    await waitFor(async () =>
      expect(await row()).toHaveTextContent(text.startsEmpty),
    );
    expect(await row()).not.toHaveTextContent(text.comesBack);
  });

  it('says the data is gone after the deletion, and nothing about keeping it', async () => {
    off({ deletedOn: TOLD });
    open();

    const item = await row();
    expect(item).toHaveTextContent(text.deleted);
    expect(item).not.toHaveTextContent(text.off('02/03/2028'));
    expect(item).not.toHaveTextContent(text.told);
    expect(item).not.toHaveTextContent(text.promise);
  });

  it('says on the turn-on confirm after the deletion that it starts empty, with no Trial', async () => {
    at('2028-04-10');
    off({ deletedOn: TOLD });
    open();
    await flipIt();

    const item = await row();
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

    const item = await row();
    expect(item).toHaveTextContent(text.refused);
    expect(item).not.toHaveTextContent(text.told);
  });

  it('says only that the data is gone while a Bill is overdue', async () => {
    off({ deletedOn: TOLD });
    turnOnBlocked = true;
    open();

    const item = await row();
    expect(item).toHaveTextContent(text.deleted);
    expect(item).not.toHaveTextContent(text.refused);
  });

  it('promises nothing where the Module has no retention', async () => {
    off();
    stored.dataRetention = null;
    open();

    expect(await row()).not.toHaveTextContent(text.retention);
    await flipIt();
    expect(await row()).toHaveTextContent(text.first);
    expect(await row()).not.toHaveTextContent(text.comesBack);
  });

  it('adds no retention sentence to the turn-off confirm with none', async () => {
    stored.dataRetention = null;
    open();
    await flipIt();

    const item = await row();
    expect(item).not.toHaveTextContent(text.retention);
    expect(item).not.toHaveTextContent(text.promise);
  });
});

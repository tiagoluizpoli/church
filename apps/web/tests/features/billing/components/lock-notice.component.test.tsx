import { m } from '@church/i18n/messages';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NEXT_BILL_KEY } from '@/features/billing/billing-queries';
import type {
  GetBillingProfile200,
  GetBillingStanding200,
} from '@/infrastructure/api/churchAPI.schemas';
import {
  DEFAULT_CHURCH_ID,
  resolvedActiveChurchStatus,
} from '@/tests/setup/active-church';
import { callerCapabilitiesFixture } from '@/tests/setup/caller-capabilities';
import { mswServer } from '@/tests/setup/msw';
import { renderRoute } from '@/tests/setup/render-route';
import { queryClient } from '@/utils/api';

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    getSession: vi
      .fn()
      .mockResolvedValue({ data: { user: { id: 'u1' }, session: {} } }),
    useSession: () => ({ data: { user: { name: 'Any Caller' } } }),
  },
}));
// The shell's own chrome isn't under test; its notices are.
vi.mock('@/components/app-shell', () => ({
  AppShell: ({
    children,
    notice,
  }: {
    children: ReactNode;
    notice?: ReactNode;
  }) => (
    <>
      {notice}
      {children}
    </>
  ),
}));
vi.mock('@/components/theme-provider', () => ({
  ThemeProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('@/components/ui/sonner', async () => ({
  Toaster: (await import('sonner')).Toaster,
}));

const API = 'http://localhost:3000/api/v1';

type Overdue = GetBillingStanding200['overdueBills'][number];

/** November's Bill, 8 days late on 20/11/2026, locking on 27/11. */
const overdueBill = (overrides: Partial<Overdue> = {}): Overdue => ({
  billId: 'b1',
  month: '2026-11-01',
  amountCentavos: 9900,
  dueOn: '2026-11-12',
  daysLate: 8,
  firstNoticeOn: '2026-11-17',
  reminderOn: '2026-11-19',
  lastNoticeOn: '2026-11-24',
  lockOn: '2026-11-27',
  ...overrides,
});

const PROFILE: GetBillingProfile200 = {
  saved: true,
  paidModuleOn: true,
  courtesyHidesAlert: false,
  savedAt: '2026-11-01T13:00:00.000Z',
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

/** A reopened December is older by due day, and locks after January. */
const reopened = (): Overdue[] => [
  overdueBill({
    billId: 'december',
    dueOn: '2026-12-10',
    daysLate: 2,
    lockOn: '2027-02-05',
  }),
  overdueBill({
    billId: 'january',
    dueOn: '2027-01-10',
    daysLate: 9,
    lockOn: '2027-01-25',
  }),
];

type State = 'paid' | 'overdue' | 'waiting' | 'locked' | 'nothing';
type Audience = 'owner' | 'manager' | 'leader' | 'volunteer' | 'member';

const CALLERS: Record<
  Audience,
  NonNullable<Parameters<typeof callerCapabilitiesFixture>[0]>
> = {
  owner: { isChurchAdmin: true, seesBills: true },
  manager: { isChurchAdmin: true },
  leader: { ledMinistries: 1, hasVolunteerMembership: true },
  volunteer: { hasVolunteerMembership: true },
  member: {},
};

let audience: Audience;
let churchId: string;
let state: State;
let bills: Overdue[];
let lockedModulesOffOn: GetBillingStanding200['lockedModulesOffOn'];
let standingReads: number;
/** The Bills whose payment was read: the ones Pagar agora opened. */
let paidBills: string[];
/** Bills paid meanwhile: their payment is refused. */
const paidMeanwhile = new Set<string>();
let standingFails: boolean;
let profile: GetBillingProfile200;
/** A closed Pagar agora dialog finds the Bill paid. */
let paidOnRead: boolean;
/** What an open Pagar agora is told of its Bill. */
let billStatus: 'unpaid' | 'paid';
/** Every read of a payment fails from now on. */
let paymentFails: boolean;

const standing = (): GetBillingStanding200 => ({
  overdueBills: state === 'paid' ? [] : bills,
  nothingToLock: state === 'nothing',
  lockedModulesOffOn: state === 'paid' ? null : lockedModulesOffOn,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-20T15:00:00.000Z'));
  audience = 'owner';
  churchId = DEFAULT_CHURCH_ID;
  state = 'overdue';
  lockedModulesOffOn = '2026-12-01';
  bills = [overdueBill()];
  standingReads = 0;
  paidBills = [];
  paidMeanwhile.clear();
  standingFails = false;
  profile = PROFILE;
  paidOnRead = false;
  billStatus = 'unpaid';
  paymentFails = false;
  mswServer.use(
    http.get(`${API}/active-church/status`, () =>
      HttpResponse.json(
        resolvedActiveChurchStatus({
          churchId,
          timezone: 'America/Sao_Paulo',
        }),
      ),
    ),
    http.get(`${API}/active-church/options`, () =>
      HttpResponse.json({ churches: [] }),
    ),
    http.get(`${API}/notifications`, () =>
      HttpResponse.json({ items: [], unreadCount: 0, nextCursor: null }),
    ),
    http.get(`${API}/notifications/ministries`, () =>
      HttpResponse.json({ ministries: [] }),
    ),
    http.get('http://localhost:3000/api/health', () => HttpResponse.json({})),
    http.get(`${API}/billing`, () =>
      HttpResponse.json({
        currentBill: null,
        billCounts: { open: 0, overdue: 0 },
        paymentMethod: 'pix-or-boleto-monthly',
        pixAutomatic: null,
        alerts: [],
      }),
    ),
    http.post(`${API}/church-settings/modules/next-bill`, () =>
      HttpResponse.json({
        issuedOn: '2026-12-01',
        dueOn: '2026-12-10',
        memberCount: 212,
        memberRange: { from: 151, upTo: 500 },
        lines: [],
        notes: [],
        runningTrials: [],
        turningOff: [],
        listPrices: [],
        totalCentavos: 0,
      }),
    ),
    http.get(`${API}/billing/bills`, () =>
      HttpResponse.json({ bills: [], nextCursor: null }),
    ),
    http.get(`${API}/caller-capabilities`, () =>
      HttpResponse.json(
        callerCapabilitiesFixture({
          ...CALLERS[audience],
          churchId,
          schedulingLocked: state === 'locked',
          schedulingLockWaiting: state === 'waiting',
        }),
      ),
    ),
    http.get(`${API}/billing/standing`, () => {
      standingReads += 1;
      return standingFails
        ? HttpResponse.json(
            { error: 'INTERNAL', message: 'do servidor' },
            { status: 500 },
          )
        : HttpResponse.json(standing());
    }),
    http.get(`${API}/billing/profile`, () => HttpResponse.json(profile)),
    http.get(`${API}/billing/bills/:billId/status`, () =>
      HttpResponse.json({ status: billStatus }),
    ),
    http.get(`${API}/billing/bills/:billId/payment`, ({ params }) => {
      paidBills.push(String(params.billId));
      if (paidMeanwhile.has(String(params.billId))) {
        return HttpResponse.json(
          { error: 'BILL_NOT_PAYABLE', message: 'Esta fatura já foi paga.' },
          { status: 409 },
        );
      }
      if (paymentFails) {
        return HttpResponse.json(
          { error: 'INTERNAL', message: 'do servidor' },
          { status: 500 },
        );
      }
      if (paidOnRead) state = 'paid';
      return HttpResponse.json({
        billId: 'b1',
        provider: 'asaas',
        totalCentavos: 9900,
        pix: { copyPaste: 'PIX', qrImagePngBase64: 'iVBORw0KGgo=' },
        boleto: null,
        cardPageUrl: null,
      });
    }),
  );
});

afterEach(() => {
  queryClient.clear();
  vi.useRealTimers();
});

/** A Church page that is no Module's screen. */
const openCorePage = () =>
  renderRoute({ initialPath: '/app/notifications', queryClient });
const openScheduleScreen = () =>
  renderRoute({ initialPath: '/app/availability', queryClient });
const openBilling = () =>
  renderRoute({ initialPath: '/app/billing', queryClient });

const banner = () => screen.findByTestId('lock-banner');
const readOnlyLine = () =>
  m.billing_lock_read_only_line({
    module: m.nav_group_volunteer_scheduling(),
  });
/** The standing can answer after the capabilities have shown a banner. */
const expectBanner = (text: string) =>
  waitFor(async () =>
    expect((await banner()).querySelector('p')).toHaveTextContent(text),
  );

/** Waits until what the caller may do has been read and shown. */
async function settled() {
  await screen.findByTestId('lock-banner-region');
  await waitFor(() => expect(queryClient.isFetching()).toBe(0));
}

describe('the banner for the Owner and Finance', () => {
  it.each([
    {
      daysLate: 0,
      expected: () => m.billing_lock_banner_overdue_today({ date: '27/11' }),
    },
    {
      daysLate: 1,
      expected: () => m.billing_lock_banner_overdue_one({ date: '27/11' }),
    },
    {
      daysLate: 8,
      expected: () =>
        m.billing_lock_banner_overdue_many({ days: 8, date: '27/11' }),
    },
  ])('says the Lock date, $daysLate days late', async ({
    daysLate,
    expected,
  }) => {
    bills = [overdueBill({ daysLate })];
    openCorePage();
    await expectBanner(expected());
  });

  it.each([
    { daysLate: 0, expected: () => m.billing_lock_banner_waiting_today() },
    { daysLate: 1, expected: () => m.billing_lock_banner_waiting_one() },
    {
      daysLate: 8,
      expected: () => m.billing_lock_banner_waiting_many({ days: 8 }),
    },
  ])('names no date while the Lock waits, $daysLate days late', async ({
    daysLate,
    expected,
  }) => {
    state = 'waiting';
    bills = [overdueBill({ daysLate })];
    openCorePage();
    await expectBanner(expected());
  });

  it.each([
    {
      current: 'locked' as const,
      expected: () => m.billing_lock_banner_locked(),
    },
    {
      current: 'nothing' as const,
      expected: () => m.billing_lock_banner_nothing(),
    },
  ])('says $current and offers Pagar agora', async ({ current, expected }) => {
    state = current;
    openCorePage();
    await expectBanner(expected());
    expect(
      within(await banner()).getByRole('button', { name: m.billing_pay_now() }),
    ).toBeVisible();
    expect(
      within(await banner()).getByRole('link', {
        name: m.billing_profile_alert_open(),
      }),
    ).toHaveAttribute('href', '/app/billing');
  });

  it('shows nothing to a paying Church', async () => {
    state = 'paid';
    openCorePage();
    await settled();
    expect(standingReads).toBe(1);
    expect(screen.queryByTestId('lock-banner')).toBeNull();
    expect(screen.queryByTestId('read-only-line')).toBeNull();
  });

  it('takes the days and the date from the Bill that locks first', async () => {
    bills = reopened();
    openCorePage();
    await expectBanner(
      m.billing_lock_banner_overdue_many({ days: 9, date: '25/01' }),
    );
    // Pagar agora stays the oldest Bill's.
    await userEvent.click(
      within(await banner()).getByRole('button', { name: m.billing_pay_now() }),
    );
    expect(await screen.findByTestId('pay-now-dialog')).toBeVisible();
    await waitFor(() => expect(paidBills).toEqual(['december']));
  });

  it('draws the ruler from that same Bill', async () => {
    bills = reopened();
    openBilling();
    const ruler = await screen.findByRole('region', {
      name: m.billing_grace_ruler_title_month({ month: 'Novembro 2026' }),
    });
    expect(ruler).toHaveTextContent(`${m.billing_grace_ruler_due()}10/01`);
    expect(ruler).toHaveTextContent(`${m.billing_grace_ruler_lock()}25/01`);
  });

  it.each([
    {
      current: 'locked' as const,
      expected: () => m.billing_lock_banner_locked(),
    },
    {
      current: 'waiting' as const,
      expected: () => m.billing_overdue_lock_waiting(),
    },
  ])('shows $current without date or button when the standing fails', async ({
    current,
    expected,
  }) => {
    state = current;
    standingFails = true;
    openCorePage();
    await expectBanner(expected());
    expect(within(await banner()).queryByRole('button')).toBeNull();
  });

  it('shows no overdue banner until the standing answers', async () => {
    standingFails = true;
    openCorePage();
    await waitFor(() => expect(standingReads).toBeGreaterThan(0));
    expect(screen.queryByTestId('lock-banner')).toBeNull();
    expect(screen.queryByText('do servidor')).toBeNull();
  });

  it('asks for Dados de cobrança first when none is saved', async () => {
    profile = { ...PROFILE, saved: false };
    const user = userEvent.setup();
    openCorePage();
    await user.click(
      within(await banner()).getByRole('button', { name: m.billing_pay_now() }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(m.billing_profile_dialog_description_unsaved()),
    ).toBeVisible();
  });

  it('shows Pagar agora as busy until its window is on screen', async () => {
    let answer = () => {};
    const asked = new Promise<void>((resolve) => {
      answer = resolve;
    });
    mswServer.use(
      http.get(`${API}/billing/profile`, async () => {
        await asked;
        return HttpResponse.json(profile);
      }),
    );
    openCorePage();
    const pay = within(await banner()).getByRole('button', {
      name: m.billing_pay_now(),
    });
    await userEvent.click(pay);
    await waitFor(() => expect(pay).toHaveAttribute('aria-disabled', 'true'));
    expect(screen.queryByRole('dialog')).toBeNull();

    answer();
    await screen.findByTestId('pay-now-dialog');
    await waitFor(() =>
      expect(pay).not.toHaveAttribute('aria-disabled', 'true'),
    );
  });

  it('goes away after paying, without a reload', async () => {
    paidOnRead = true;
    const user = userEvent.setup();
    openCorePage();
    await user.click(
      within(await banner()).getByRole('button', { name: m.billing_pay_now() }),
    );
    await screen.findByTestId('pay-now-dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId('lock-banner')).toBeNull());
  });

  it('reads the next Bill again once paid, drafted previews too', async () => {
    paidOnRead = true;
    const shown = [...NEXT_BILL_KEY, 'church-1', []];
    const drafted = [...NEXT_BILL_KEY, 'church-1', [{ module: 'scheduling' }]];
    queryClient.setQueryData(shown, {});
    queryClient.setQueryData(drafted, {});
    const user = userEvent.setup();
    openCorePage();
    await user.click(
      within(await banner()).getByRole('button', { name: m.billing_pay_now() }),
    );
    await screen.findByTestId('pay-now-dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId('lock-banner')).toBeNull());
    await waitFor(() => {
      expect(queryClient.getQueryState(shown)?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(drafted)?.isInvalidated).toBe(true);
    });
  });
});

describe('who may not see the bills', () => {
  it.each([
    {
      current: 'waiting' as const,
      expected: () => m.billing_lock_banner_manager_waiting(),
    },
    {
      current: 'locked' as const,
      expected: () => m.billing_lock_banner_manager_locked(),
    },
  ])('tells the manager once $current, with no button and no money', async ({
    current,
    expected,
  }) => {
    audience = 'manager';
    state = current;
    openScheduleScreen();
    await expectBanner(expected());
    expect(within(await banner()).queryByRole('button')).toBeNull();
    expect(screen.queryByTestId('read-only-line')).toBeNull();
    expect(standingReads).toBe(0);
  });

  it.each([
    'overdue',
    'nothing',
    'paid',
  ] as const)('shows the manager no banner when %s', async (current) => {
    audience = 'manager';
    state = current;
    openCorePage();
    await settled();
    expect(screen.queryByTestId('lock-banner')).toBeNull();
    expect(standingReads).toBe(0);
  });

  it.each([
    'leader',
    'volunteer',
  ] as const)('shows the %s the read-only line on a Scheduling screen only', async (who) => {
    audience = who;
    state = 'locked';
    openScheduleScreen();
    expect(await screen.findByTestId('read-only-line')).toHaveTextContent(
      readOnlyLine(),
    );
    expect(screen.queryByTestId('lock-banner')).toBeNull();
    expect(standingReads).toBe(0);
  });

  it('announces the line once, not again on the next screen', async () => {
    vi.useFakeTimers({
      shouldAdvanceTime: true,
      now: new Date('2026-11-20T15:00:00.000Z'),
    });
    audience = 'volunteer';
    state = 'locked';
    // Announced is remembered per Church for the visit: a Church of its own.
    churchId = 'church-said-once';
    const { router } = openScheduleScreen();
    const announced = () =>
      screen
        .getAllByRole('status')
        .filter((region) => region.textContent === readOnlyLine());

    await waitFor(() => expect(announced()).toHaveLength(1));
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(announced()).toHaveLength(0);

    await act(() => router.navigate({ to: '/app/notifications' }));
    await act(() => router.navigate({ to: '/app/my-schedule' }));
    await screen.findByTestId('read-only-line');
    expect(announced()).toHaveLength(0);
  });

  it('shows no line on a page that is no Module’s', async () => {
    audience = 'member';
    state = 'locked';
    openCorePage();
    await settled();
    expect(screen.queryByTestId('read-only-line')).toBeNull();
    expect(standingReads).toBe(0);
  });

  it.each([
    'paid',
    'overdue',
    'waiting',
    'nothing',
  ] as const)('shows a volunteer nothing when %s, and asks nothing about bills', async (current) => {
    audience = 'volunteer';
    state = current;
    openScheduleScreen();
    await settled();
    expect(screen.queryByTestId('lock-banner')).toBeNull();
    expect(screen.queryByTestId('read-only-line')).toBeNull();
    expect(standingReads).toBe(0);
  });
});

describe('while something is overdue', () => {
  const MINUTE_MS = 60_000;

  it('asks again every minute, and stops with the banner once it is paid', async () => {
    vi.useFakeTimers({
      shouldAdvanceTime: true,
      now: new Date('2026-11-20T15:00:00.000Z'),
    });
    openCorePage();
    await banner();
    expect(standingReads).toBe(1);

    state = 'paid';
    await act(() => vi.advanceTimersByTimeAsync(MINUTE_MS + 1000));
    await waitFor(() => expect(screen.queryByTestId('lock-banner')).toBeNull());
    const last = standingReads;
    await act(() => vi.advanceTimersByTimeAsync(3 * MINUTE_MS));
    expect(standingReads).toBe(last);
  });
});

describe('the Pagar agora window', () => {
  const MINUTE_MS = 60_000;
  const october = () =>
    overdueBill({
      billId: 'october',
      month: '2026-10-01',
      dueOn: '2026-10-12',
    });

  beforeEach(() => {
    vi.useFakeTimers({
      shouldAdvanceTime: true,
      now: new Date('2026-11-20T15:00:00.000Z'),
    });
    bills = [october(), overdueBill({ billId: 'november' })];
  });

  /** Someone pays October elsewhere, and the minute's read sees it. */
  async function payOctober() {
    await screen.findByText('PIX');
    paidMeanwhile.add('october');
    bills = bills.filter(({ billId }) => billId !== 'october');
    await act(() => vi.advanceTimersByTimeAsync(MINUTE_MS + 1000));
  }

  async function expectStillOctober() {
    expect(await screen.findByTestId('pay-now-not-payable')).toHaveTextContent(
      m.billing_pay_codes_gone(),
    );
    expect(screen.getByTestId('pay-now-dialog')).toHaveTextContent(
      m.billing_pay_title({ month: 'Outubro 2026' }),
    );
    expect(screen.queryByText('PIX')).toBeNull();
    expect(new Set(paidBills)).toEqual(new Set(['october']));
  }

  it('keeps its Bill when the banner moves on to the next one', async () => {
    openCorePage();
    await userEvent.click(
      within(await banner()).getByRole('button', { name: m.billing_pay_now() }),
    );
    await payOctober();
    await expectStillOctober();
  });

  it('stays after the banner is gone, until it is closed', async () => {
    bills = [october()];
    openCorePage();
    await userEvent.click(
      within(await banner()).getByRole('button', { name: m.billing_pay_now() }),
    );
    await payOctober();
    await expectStillOctober();
    await waitFor(() => expect(screen.queryByTestId('lock-banner')).toBeNull());

    await userEvent.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByTestId('pay-now-dialog')).toBeNull(),
    );
    // Its button is gone: focus goes to the page's heading.
    const heading = screen.getByRole('heading', { level: 1, hidden: true });
    await waitFor(() => expect(heading).toHaveFocus());
  });

  it('says Pagamento confirmado within seconds, and the banner goes at once (#2040)', async () => {
    bills = [october()];
    openCorePage();
    await userEvent.click(
      within(await banner()).getByRole('button', { name: m.billing_pay_now() }),
    );
    await screen.findByText('PIX');
    billStatus = 'paid';
    paidMeanwhile.add('october');
    bills = [];
    await act(() => vi.advanceTimersByTimeAsync(6000));

    const dialog = await screen.findByTestId('pay-now-dialog');
    await waitFor(() =>
      expect(dialog).toHaveTextContent(
        'Pagamento confirmadoA fatura de Outubro 2026 está paga.',
      ),
    );
    await waitFor(() => expect(screen.queryByTestId('lock-banner')).toBeNull());
    expect(dialog).toHaveTextContent('Pagamento confirmado');
    expect(screen.queryByTestId('pay-now-not-payable')).toBeNull();
    expect(screen.queryByText('PIX')).toBeNull();
  });

  it('drops the codes when the Bill is no longer overdue and its payment cannot be read (#1918)', async () => {
    bills = [october()];
    openCorePage();
    await userEvent.click(
      within(await banner()).getByRole('button', { name: m.billing_pay_now() }),
    );
    await screen.findByText('PIX');
    paymentFails = true;
    bills = [];
    await act(() => vi.advanceTimersByTimeAsync(MINUTE_MS + 1000));

    const alert = await screen.findByTestId('pay-now-error');
    expect(within(alert).getByRole('button')).toBeVisible();
    expect(screen.queryByText('PIX')).toBeNull();
  });

  it("keeps its Bill when opened from Faturamento's alert", async () => {
    openBilling();
    const [first] = await screen.findAllByTestId('overdue-bill');
    await userEvent.click(within(first as HTMLElement).getByRole('button'));
    await payOctober();
    await expectStillOctober();

    await userEvent.keyboard('{Escape}');
    const heading = screen.getByRole('heading', {
      level: 1,
      name: 'Faturamento',
      hidden: true,
    });
    await waitFor(() => expect(heading).toHaveFocus());
  });
});

describe('Faturamento', () => {
  it('has no banner: its own alert says it (#1984)', async () => {
    openBilling();

    expect(await screen.findAllByTestId('overdue-bill')).toHaveLength(1);
    await settled();

    expect(screen.queryByTestId('lock-banner')).toBeNull();
  });

  const ruler = () =>
    screen.findByRole('region', { name: m.billing_grace_ruler_title() });
  const steps = async () =>
    within(await ruler())
      .getAllByRole('listitem')
      .map((item) => item.textContent);

  it('draws the dates in order with today between them', async () => {
    openBilling();
    expect(await steps()).toEqual([
      `${m.billing_grace_ruler_due()}12/11`,
      `${m.billing_grace_ruler_reminder()}19/11`,
      `${m.billing_grace_ruler_today()}20/11`,
      `${m.billing_grace_ruler_last_notice()}24/11`,
      `${m.billing_grace_ruler_lock()}27/11`,
    ]);
    expect(within(await ruler()).getAllByRole('listitem')[2]).toHaveAttribute(
      'aria-current',
      'date',
    );
  });

  it('marks today on a date it falls on, and leaves out an unsent reminder', async () => {
    bills = [overdueBill({ reminderOn: null, lastNoticeOn: '2026-11-20' })];
    openBilling();
    expect(await steps()).toEqual([
      `${m.billing_grace_ruler_due()}12/11`,
      `${m.billing_grace_ruler_last_notice()} · ${m.billing_grace_ruler_today()}20/11`,
      `${m.billing_grace_ruler_lock()}27/11`,
    ]);
  });

  it('names no Lock day while the Lock waits for an event to end', async () => {
    state = 'waiting';
    bills = [overdueBill({ lockOn: '2026-11-19' })];
    openBilling();
    await waitFor(async () =>
      expect((await steps()).at(-1)).toBe(
        `${m.billing_grace_ruler_lock()}${m.billing_grace_ruler_after_event()}`,
      ),
    );
  });

  it('ends on the day the Modules are turned off once locked', async () => {
    state = 'locked';
    bills = [overdueBill({ lockOn: '2026-11-19' })];
    openBilling();
    await waitFor(async () =>
      expect((await steps()).at(-1)).toBe(
        `${m.billing_grace_ruler_off()}01/12`,
      ),
    );
  });

  it('lists two overdue Bills oldest first, each with its own Pagar agora', async () => {
    bills = [
      overdueBill({
        billId: 'october',
        month: '2026-10-01',
        dueOn: '2026-10-12',
      }),
      overdueBill(),
    ];
    openBilling();
    const rows = await screen.findAllByTestId('overdue-bill');
    expect(
      rows.map((row) => within(row).getByRole('button').textContent),
    ).toEqual([m.billing_pay_now(), m.billing_pay_now()]);
    expect(rows[0]).toHaveTextContent('12/10');
    expect(rows[1]).toHaveTextContent('12/11');
    expect(
      screen.getByRole('status', { name: m.billing_overdue_title_many() }),
    ).toHaveTextContent(m.billing_overdue_lock_on({ date: '27/11' }));
  });

  it.each([
    {
      count: 1,
      expected: () => m.billing_overdue_unlock_one({ month: 'dezembro' }),
    },
    {
      count: 2,
      expected: () => m.billing_overdue_unlock_many({ month: 'dezembro' }),
    },
  ])('says what unlocks with $count overdue', async ({ count, expected }) => {
    state = 'locked';
    bills = Array.from({ length: count }, (_, index) =>
      overdueBill({ billId: `b${index}` }),
    );
    openBilling();
    expect(await screen.findByText(expected())).toBeVisible();
  });

  it('names the 1st the server says, this month during a vigil on it (#1912)', async () => {
    vi.setSystemTime(new Date('2026-12-01T03:30:00.000Z'));
    state = 'locked';
    bills = [overdueBill()];
    openBilling();
    expect(
      await screen.findByText(
        m.billing_overdue_unlock_one({ month: 'dezembro' }),
      ),
    ).toBeVisible();
  });

  it('shows no ruler with nothing to lock', async () => {
    state = 'nothing';
    openBilling();
    await screen.findByTestId('overdue-bill');
    expect(
      screen.queryByRole('region', { name: m.billing_grace_ruler_title() }),
    ).toBeNull();
  });

  it('shows a paying Church no alert and no ruler', async () => {
    state = 'paid';
    openBilling();
    await settled();
    expect(screen.queryByTestId('overdue-bill')).toBeNull();
    expect(
      screen.queryByRole('region', { name: m.billing_grace_ruler_title() }),
    ).toBeNull();
  });
});

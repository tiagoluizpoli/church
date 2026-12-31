import { m } from '@church/i18n/messages';
import { overwriteGetLocale } from '@church/i18n/runtime';
import { focusManager, onlineManager } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, HttpResponse, http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  GetBilling200,
  GetBillingProfile200,
  GetBillPayment200,
  GetBillStatus200,
  ListBills200,
  PreviewNextBill200,
  RevokeAccessRoleBody,
  SaveBillingProfileBody,
} from '@/infrastructure/api/churchAPI.schemas';
import { CepLookupFailed } from '@/shared/church-settings/cep-client';
import {
  DEFAULT_CHURCH_ID,
  resolvedActiveChurchStatus,
} from '@/tests/setup/active-church';
import {
  CALLER_MEMBER_ID,
  callerCapabilitiesFixture,
} from '@/tests/setup/caller-capabilities';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { waitForDialogFocus } from '@/tests/setup/dialog';
import { mswServer } from '@/tests/setup/msw';
import { renderRoute } from '@/tests/setup/render-route';
import { atViewportWidth } from '@/tests/setup/viewport';
import { queryClient } from '@/utils/api';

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

const supportEmail = vi.hoisted(() => ({ value: null as string | null }));
vi.mock('@church/app-config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@church/app-config')>();
  return {
    ...actual,
    appConfig: {
      ...actual.appConfig,
      get supportEmail() {
        return supportEmail.value;
      },
    },
  };
});

const lookupCep = vi.fn();
vi.mock('@/shared/church-settings/cep-client', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@/shared/church-settings/cep-client')
  >()),
  lookupCep: (...args: unknown[]) => lookupCep(...args),
}));

const API = 'http://localhost:3000/api/v1';
const PROFILE = `${API}/billing/profile`;

/** What Core knows: the Legal Profile and the Main Address, not saved. */
const PREFILL: GetBillingProfile200 = {
  saved: false,
  paidModuleOn: true,
  courtesyHidesAlert: false,
  savedAt: null,
  legalName: 'Igreja Semente do Brasil',
  documentType: 'cnpj',
  document: '11222333000181',
  email: null,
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

const SAVED: GetBillingProfile200 = {
  ...PREFILL,
  saved: true,
  savedAt: '2026-12-20T13:00:00.000Z',
  legalName: 'Igreja Semente',
  document: '12ABC34501DE35',
  email: 'tesouraria@semente.test',
};

const BILL: PreviewNextBill200 = {
  issuedOn: '2027-01-01',
  dueOn: '2027-01-10',
  memberCount: 212,
  memberRange: { from: 151, upTo: 500 },
  lines: [],
  notes: [],
  runningTrials: [],
  turningOff: [],
  listPrices: [
    {
      module: 'scheduling',
      isOn: true,
      rangePrices: [
        { from: 0, upTo: 150, priceReais: 50 },
        { from: 151, upTo: 500, priceReais: 99 },
        { from: 501, upTo: null, priceReais: 139 },
      ],
    },
  ],
  totalCentavos: 0,
};

type Bill = ListBills200['bills'][number];

/** November 2026's Bill: a whole month of Volunteer Scheduling, due on the 10th. */
const bill = (overrides: Partial<Bill> = {}): Bill => ({
  id: '6f1b6a52-6a3e-4f4e-9b8c-3d2a1e0f1790',
  month: '2026-11-01',
  issuedAt: '2026-11-01T03:00:00.000Z',
  dueOn: '2026-11-10',
  totalCentavos: 9900,
  standing: 'open',
  paidOn: null,
  paidWith: null,
  forgivenReason: null,
  canPay: true,
  canOpenReceipt: false,
  serviceInvoice: null,
  lines: [
    {
      module: 'scheduling',
      kind: 'full',
      firstDay: '2026-11-01',
      lastDay: '2026-11-30',
      days: 30,
      unitPriceReais: 99,
      amountCentavos: 9900,
    },
  ],
  ...overrides,
});

const BOLETO = {
  line: '34191.79001 01043.510047 91020.150008 1 90020000009900',
  pdfUrl: 'https://sandbox.asaas.com/b/pdf/1790',
  validUntil: '2027-11-10',
};

const PAYMENT: GetBillPayment200 = {
  billId: bill().id,
  provider: 'asaas',
  totalCentavos: 9900,
  pix: { copyPaste: 'PIX-COPIA-E-COLA-1790', qrImagePngBase64: 'iVBORw0KGgo=' },
  boleto: BOLETO,
  cardPageUrl: 'https://sandbox.asaas.com/i/1790',
};

let billing: GetBilling200;
/** Faturas anteriores' pages, by the cursor they are asked with ('' for the first). */
let pastPages: Record<string, ListBills200>;
let payment: GetBillPayment200;
let paymentReads: string[];
let profile: GetBillingProfile200;
let caller: NonNullable<Parameters<typeof callerCapabilitiesFixture>[0]>;
/** The server refuses Faturamento's reads to whoever doesn't see the bills. */
const FORBIDDEN = () =>
  HttpResponse.json(
    { error: 'FORBIDDEN', message: 'do servidor' },
    { status: 403 },
  );
let saves: SaveBillingProfileBody[];
let profileReads: number;
/** Each `revokeAccessRole`: whose role, and which. */
let drops: { memberId: string; body: RevokeAccessRoleBody }[];
let capabilityReads: number;
/** Reads of getBilling and listBills: what a closed Pagar agora dialog refreshes. */
let billingReads: number;
let pastReads: number;
/** The payment read's answer; set to a refusal to answer the next read with it. */
let paymentRefusal: { status: number; error: string } | null;
/** What an open Pagar agora is told of its Bill; null fails the read. */
let billStatus: GetBillStatus200['status'] | null;
let statusReads: string[];

beforeEach(() => {
  // November 5th in São Paulo: the fixture Bill (due on the 10th) isn't past due yet.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-05T15:00:00.000Z'));
  billingReads = 0;
  pastReads = 0;
  paymentRefusal = null;
  billStatus = 'unpaid';
  statusReads = [];
  lookupCep.mockReset();
  billing = {
    isBillingOff: false,
    billCounts: { open: 1, overdue: 0 },
    currentBill: bill(),
    paymentMethod: 'pix-or-boleto-monthly',
    // The deployment's setting is off: the server sends no state.
    pixAutomatic: null,
    alerts: [],
    courtesy: null,
    showsServiceInvoices: false,
  };
  pastPages = { '': { bills: [], showsServiceInvoices: false } };
  payment = PAYMENT;
  paymentReads = [];
  profile = PREFILL;
  caller = { seesBills: true };
  saves = [];
  profileReads = 0;
  drops = [];
  capabilityReads = 0;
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
      capabilityReads += 1;
      return HttpResponse.json(callerCapabilitiesFixture(caller));
    }),
    http.delete(
      `${API}/people/:memberId/access-roles`,
      async ({ params, request }) => {
        const body = (await request.json()) as RevokeAccessRoleBody;
        drops.push({ memberId: String(params.memberId), body });
        // Financeiro dropped: a plain Church Member, who no longer sees the bills.
        caller = {};
        return HttpResponse.json({
          memberId: params.memberId,
          role: body.role,
          ministryId: null,
          changed: true,
        });
      },
    ),
    http.post(`${API}/church-settings/modules/next-bill`, () =>
      caller.seesBills ? HttpResponse.json(BILL) : FORBIDDEN(),
    ),
    http.get(`${API}/billing`, () => {
      billingReads += 1;
      return caller.seesBills ? HttpResponse.json(billing) : FORBIDDEN();
    }),
    http.get(`${API}/billing/bills`, ({ request }) => {
      if (!caller.seesBills) return FORBIDDEN();
      pastReads += 1;
      const cursor = new URL(request.url).searchParams.get('cursor') ?? '';
      return HttpResponse.json(pastPages[cursor]);
    }),
    http.get(`${API}/billing/bills/:billId/payment`, ({ params }) => {
      paymentReads.push(String(params.billId));
      if (paymentRefusal) {
        return HttpResponse.json(
          { error: paymentRefusal.error, message: 'do servidor' },
          { status: paymentRefusal.status },
        );
      }
      return HttpResponse.json(payment);
    }),
    http.get(`${API}/billing/bills/:billId/status`, ({ params }) => {
      statusReads.push(String(params.billId));
      return billStatus
        ? HttpResponse.json({ status: billStatus })
        : HttpResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    }),
    http.get(PROFILE, () => {
      profileReads += 1;
      return caller.seesBills ? HttpResponse.json(profile) : FORBIDDEN();
    }),
    http.put(PROFILE, async ({ request }) => {
      const body = (await request.json()) as SaveBillingProfileBody;
      saves.push(body);
      if (body.document !== '12.ABC.345/01DE-35') {
        return HttpResponse.json(
          { error: 'DOCUMENT_INVALID', message: 'do servidor' },
          { status: 422 },
        );
      }
      profile = {
        ...SAVED,
        legalName: body.legalName,
        email: body.email,
        address: body.address,
      };
      return HttpResponse.json(profile);
    }),
  );
});

afterEach(() => {
  overwriteGetLocale(() => 'pt-BR');
  queryClient.clear();
  vi.useRealTimers();
});

const open = () => renderRoute({ initialPath: '/app/billing', queryClient });
// By test id: the loading panel wears the same heading.
const panel = () => screen.findByTestId('billing-profile');
const ALERT = 'Adicione os dados de cobrança';

/** The overdue alert's read, with one late Bill. */
const standingOf = (billId: string, facts: object = {}) =>
  http.get(`${API}/billing/standing`, () =>
    HttpResponse.json({
      overdueBills: [
        {
          billId,
          month: '2026-11-01',
          amountCentavos: 9900,
          dueOn: '2026-11-01',
          daysLate: 4,
          firstNoticeOn: '2026-11-06',
          reminderOn: null,
          lastNoticeOn: '2026-11-13',
          lockOn: '2026-11-16',
        },
      ],
      lockedModulesOffOn: null,
      nothingToLock: false,
      ...facts,
    }),
  );

describe('who opens Faturamento', () => {
  it.each([
    ['an Admin', { isChurchAdmin: true }],
    ['a Church Member', {}],
  ])('tells %s they have no access, and asks for nothing', async (_, who) => {
    caller = who;
    open();

    expect(await screen.findByText(m.shell_no_access())).toBeVisible();
    expect([billingReads, pastReads, profileReads]).toEqual([0, 0, 0]);
  });

  it('names in the header what prices the Church and how many of all its Bills are unpaid', async () => {
    // More than this month's Bill alone: the server counts every one.
    billing = { ...billing, billCounts: { open: 2, overdue: 3 } };
    open();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Faturamento' }),
    ).toHaveFocus();
    expect(await screen.findByTestId('billing-range-chip')).toHaveTextContent(
      /^Faixa de preço151 a 500 membros$/,
    );
    expect(screen.getByTestId('billing-count-chip')).toHaveTextContent(
      /^Maior número de membros no mês212$/,
    );
    expect(await screen.findByTestId('billing-open-chip')).toHaveTextContent(
      /^Faturas em aberto2$/,
    );
    expect(screen.getByTestId('billing-overdue-chip')).toHaveTextContent(
      /^Faturas atrasadas3$/,
    );
  });

  it('names them in English too', async () => {
    overwriteGetLocale(() => 'en');
    open();

    expect(await screen.findByTestId('billing-open-chip')).toHaveTextContent(
      /^Open bills1$/,
    );
    expect(screen.getByTestId('billing-overdue-chip')).toHaveTextContent(
      /^Overdue bills0$/,
    );
    expect(await screen.findByTestId('billing-range-chip')).toHaveTextContent(
      /^Price range151 to 500 members$/,
    );
    expect(screen.getByTestId('billing-count-chip')).toHaveTextContent(
      /^Highest member count this month212$/,
    );
  });

  it('counts nothing while the Bills cannot be read', async () => {
    mswServer.use(
      http.get(`${API}/billing`, () =>
        HttpResponse.json({ error: 'BOOM', message: 'x' }, { status: 422 }),
      ),
    );
    open();

    expect(await screen.findByTestId('billing-error')).toBeVisible();
    expect(await screen.findByTestId('billing-range-chip')).toBeVisible();
    expect(screen.queryByTestId('billing-open-chip')).toBeNull();
    expect(screen.queryByTestId('billing-overdue-chip')).toBeNull();
  });
});

describe('Dados de cobrança', () => {
  it('shows the prefill marked as not saved, and asks for the profile while a paid Module is on', async () => {
    open();

    const region = await panel();
    expect(within(region).getByText('Ainda não salvos')).toBeVisible();
    expect(within(region).getByText('Igreja Semente do Brasil')).toBeVisible();
    expect(within(region).getByText('11.222.333/0001-81')).toBeVisible();
    expect(
      within(region).getByText(
        'Avenida Brasil, s/n · Jardim · Campinas/SP · 13020-000',
      ),
    ).toBeVisible();
    expect(within(region).getByText('Não informado')).toBeVisible();
    const alert = screen.getByRole('status', { name: ALERT });
    expect(alert).toHaveTextContent(m.billing_profile_alert_short());
    // Dados de cobrança is on this page: no link away from it.
    expect(within(alert).queryByRole('link')).toBeNull();
  });

  it('opens the dialog from the alert, which leaves once the details are saved', async () => {
    const user = userEvent.setup();
    profile = {
      ...PREFILL,
      document: '12ABC34501DE35',
      email: 'tesouraria@semente.test',
    };
    open();

    await panel();
    await user.click(
      within(screen.getByRole('status', { name: ALERT })).getByRole('button', {
        name: 'Adicionar dados de cobrança',
      }),
    );
    await user.click(
      within(
        await screen.findByRole('dialog', { name: 'Dados de cobrança' }),
      ).getByRole('button', { name: 'Salvar' }),
    );

    expect(await screen.findByText('Dados de cobrança salvos.')).toBeVisible();
    await waitFor(() =>
      expect(screen.queryByRole('status', { name: ALERT })).toBeNull(),
    );
  });

  it('asks once: not in the alert while Fatura atual asks', async () => {
    billing = {
      ...billing,
      currentBill: bill({ standing: 'no-payer', canPay: false }),
    };
    open();

    await panel();
    expect(
      within(await screen.findByTestId('current-bill')).getByRole('button', {
        name: 'Adicionar dados de cobrança',
      }),
    ).toBeVisible();
    expect(screen.queryByRole('status', { name: ALERT })).toBeNull();
  });

  const NOTHING_KNOWN = {
    legalName: null,
    documentType: null,
    document: null,
    address: null,
  };

  it('has no second button in the empty panel while the alert asks', async () => {
    profile = { ...PREFILL, ...NOTHING_KNOWN };
    open();

    const region = await panel();
    await screen.findByRole('status', { name: ALERT });
    expect(within(region).queryByRole('button')).toBeNull();
  });

  it('keeps the empty panel’s button while nothing above asks', async () => {
    profile = { ...PREFILL, ...NOTHING_KNOWN, paidModuleOn: false };
    open();

    expect(
      within(await panel()).getByRole('button', {
        name: 'Adicionar dados de cobrança',
      }),
    ).toBeVisible();
  });

  it('names no single field while most are empty', async () => {
    profile = { ...PREFILL, ...NOTHING_KNOWN };
    open();

    await userEvent.click(
      within(await screen.findByRole('status', { name: ALERT })).getByRole(
        'button',
        {
          name: 'Adicionar dados de cobrança',
        },
      ),
    );
    expect(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: 'Salvar',
      }),
    ).toHaveAccessibleDescription(m.billing_profile_missing_many());
  });

  it('asks for nothing while no paid Module is on', async () => {
    profile = { ...PREFILL, paidModuleOn: false };
    open();

    expect(within(await panel()).getByText('Ainda não salvos')).toBeVisible();
    expect(screen.queryByRole('status', { name: ALERT })).toBeNull();
  });

  it('asks for nothing while a Courtesy waits for its ending notice', async () => {
    profile = { ...PREFILL, courtesyHidesAlert: true };
    open();

    expect(within(await panel()).getByText('Ainda não salvos')).toBeVisible();
    expect(screen.queryByRole('status', { name: ALERT })).toBeNull();
  });

  it.each([
    ['not saved', PREFILL],
    ['saved', SAVED],
  ])('keeps Editar on the title row while the details are %s', async (_, given) => {
    profile = given;
    open();

    const region = await panel();
    const row = within(region).getByRole('heading', {
      name: 'Dados de cobrança',
    }).parentElement?.parentElement;
    expect(row).toContainElement(
      within(region).getByRole('button', { name: 'Editar' }),
    );
    expect(row).not.toHaveTextContent('Confira e salve');
    expect(row).not.toHaveClass('flex-wrap');
  });

  it('shows the saved profile, with no mark and no alert', async () => {
    profile = SAVED;
    open();

    const region = await panel();
    expect(within(region).getByText('12.ABC.345/01DE-35')).toBeVisible();
    expect(within(region).getByText('tesouraria@semente.test')).toBeVisible();
    expect(within(region).queryByText('Ainda não salvos')).toBeNull();
    expect(screen.queryByRole('status', { name: ALERT })).toBeNull();
  });

  it('edits it in the dialog: a wrong document is refused there, a right one is saved', async () => {
    const user = userEvent.setup();
    open();

    await user.click(
      within(await panel()).getByRole('button', { name: 'Editar' }),
    );
    await waitForDialogFocus();
    const dialog = screen.getByRole('dialog', { name: 'Dados de cobrança' });
    const document = within(dialog).getByLabelText('CNPJ');
    expect(document).toHaveValue('11.222.333/0001-81');
    expect(within(dialog).getByLabelText('CEP')).toHaveValue('13020-000');

    const save = within(dialog).getByRole('button', { name: 'Salvar' });
    // No billing email yet: nothing to save.
    expect(save).toHaveAttribute('aria-disabled', 'true');
    expect(save).toHaveAccessibleDescription(
      m.billing_profile_missing_fields({ fields: m.billing_profile_email() }),
    );
    await user.type(
      within(dialog).getByLabelText('E-mail de cobrança'),
      'tesouraria@semente.test',
    );
    expect(save).not.toHaveAttribute('aria-disabled', 'true');
    expect(within(dialog).queryByTestId('billing-profile-missing')).toBeNull();
    await user.click(save);

    expect(
      await within(dialog).findByText(m.billing_profile_document_invalid()),
    ).toBeVisible();
    expect(document).toHaveAttribute('aria-invalid', 'true');

    await user.clear(document);
    await user.type(document, '12.ABC.345/01DE-35');
    expect(
      within(dialog).queryByText(m.billing_profile_document_invalid()),
    ).toBeNull();
    await user.click(save);

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(saves.at(-1)).toEqual({
      legalName: 'Igreja Semente do Brasil',
      documentType: 'cnpj',
      document: '12.ABC.345/01DE-35',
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
    });
    expect(await screen.findByText('Dados de cobrança salvos.')).toBeVisible();
    const region = await panel();
    expect(within(region).getByText('12.ABC.345/01DE-35')).toBeVisible();
    expect(within(region).queryByText('Ainda não salvos')).toBeNull();
    expect(screen.queryByRole('status', { name: ALERT })).toBeNull();
  });
});

describe('Seu perfil Financeiro', () => {
  const financePanel = () =>
    screen.queryByRole('region', { name: 'Seu perfil Financeiro' });

  it('offers Largar to a Finance-only holder, at the foot of the page', async () => {
    open();

    const region = await screen.findByRole('region', {
      name: 'Seu perfil Financeiro',
    });
    expect(
      within(region).getByText(m.access_role_finance_allows()),
    ).toBeVisible();
    expect(
      within(region).getByRole('button', { name: 'Largar' }),
    ).toBeVisible();
    // Sonner's toast list is a region too, outside the page.
    const toasts = screen.getByRole('region', { name: /^Notifications/ });
    const regions = screen
      .getAllByRole('region')
      .filter((found) => found !== toasts);
    expect(regions.at(-1)).toBe(region);
  });

  it.each([
    // The fixture gives the Owner and an Admin holding Financeiro the same rules.
    [
      'the Owner, or an Admin holding Financeiro',
      { isChurchAdmin: true, seesBills: true },
    ],
    [
      'a Leader holding Financeiro, who opens their own page',
      { ledMinistries: 1, seesBills: true },
    ],
    [
      'a Finance holder the answer names no Church Member id',
      { seesBills: true, memberId: null },
    ],
  ])('hides it from %s', async (_, who) => {
    caller = who;
    open();

    await panel();
    expect(financePanel()).toBeNull();
  });

  it("drops your own Financeiro with #1544's dialog, then lands on Início with the menu read again", async () => {
    const user = userEvent.setup();
    const { router } = open();

    const region = await screen.findByRole('region', {
      name: 'Seu perfil Financeiro',
    });
    await user.click(within(region).getByRole('button', { name: 'Largar' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(
      within(dialog).getByText(
        m.person_access_drop_title({ role: m.access_role_finance() }),
      ),
    ).toBeVisible();
    expect(
      within(dialog).getByText(m.person_access_drop_finance_description()),
    ).toBeVisible();
    const readsBefore = capabilityReads;
    await user.click(
      within(dialog).getByRole('button', { name: m.person_access_drop() }),
    );

    await waitFor(() =>
      expect(router.state.location.pathname).toMatch(/^\/app(\/dashboard)?$/),
    );
    expect(drops).toEqual([
      {
        memberId: CALLER_MEMBER_ID,
        body: { role: 'finance', ministryId: null },
      },
    ]);
    expect(capabilityReads).toBeGreaterThan(readsBefore);
    expect(
      await screen.findByText(
        m.person_access_dropped_toast({ role: m.access_role_finance() }),
      ),
    ).toBeVisible();
  });

  it("keeps nothing of Faturamento's reads after Largar", async () => {
    const user = userEvent.setup();
    const { router } = open();

    const region = await screen.findByRole('region', {
      name: 'Seu perfil Financeiro',
    });
    await panel();
    const held = (key: string) =>
      queryClient
        .getQueriesData({ queryKey: [key] })
        .filter(([, data]) => data !== undefined);
    await waitFor(() => expect(held('next-bill')).not.toEqual([]));
    expect(held('billing-profile')).not.toEqual([]);
    await user.click(within(region).getByRole('button', { name: 'Largar' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(
      within(dialog).getByRole('button', { name: m.person_access_drop() }),
    );

    await waitFor(() =>
      expect(router.state.location.pathname).toMatch(/^\/app(\/dashboard)?$/),
    );
    expect(held('billing-profile')).toEqual([]);
    expect(held('next-bill')).toEqual([]);
  });
});

describe('Fatura atual', () => {
  // By test id: the loading panel wears the same heading.
  const current = () => screen.findByTestId('current-bill');

  it('shows the total, month, issued and due days and lines, with Pagar agora', async () => {
    open();

    const region = await current();
    expect(region).toHaveTextContent(
      'Novembro 2026 · Emitida em 01/11 · vence em 10/11',
    );
    expect(region).toHaveTextContent(
      'Escala de voluntáriosNovembro 2026, mês inteiroR$ 99,00',
    );
    // The amount leads; the lines don't repeat it as a total.
    expect(within(region).getByTestId('current-bill-total')).toHaveTextContent(
      'R$ 99,00',
    );
    expect(region).not.toHaveTextContent('Total');
    expect(region).toHaveTextContent('Pix, boleto ou cartão');
    expect(within(region).getByTestId('bill-standing')).toHaveTextContent(
      'Em aberto',
    );
    expect(
      within(region).getByRole('button', { name: 'Pagar agora' }),
    ).toBeVisible();
  });

  it.each([
    ['overdue', true, 'Atrasada'],
    ['paid', false, 'Paga'],
    ['no-payer', false, 'Sem dados de cobrança'],
  ] as const)('reads %s as "%s"', async (standing, canPay, label) => {
    billing = { ...billing, currentBill: bill({ standing, canPay }) };
    open();

    const region = await current();
    expect(within(region).getByTestId('bill-standing')).toHaveTextContent(
      label,
    );
    expect(
      within(region).queryByRole('button', { name: 'Pagar agora' }) !== null,
    ).toBe(canPay);
  });

  it('asks for the billing details on a Bill with no payer', async () => {
    billing = {
      ...billing,
      currentBill: bill({ standing: 'no-payer', canPay: false }),
    };
    open();

    const region = await current();
    expect(within(region).getByTestId('bill-standing')).toHaveTextContent(
      'Sem dados de cobrança',
    );
    expect(region).toHaveTextContent(
      'Adicionar dados de cobrançaSem os dados de cobrança, não dá para pagar esta fatura.',
    );
  });

  it('adds the billing details from the line that asks for them', async () => {
    billing = {
      ...billing,
      currentBill: bill({ standing: 'no-payer', canPay: false }),
    };
    open();

    await userEvent.click(
      await within(await current()).findByRole('button', {
        name: 'Adicionar dados de cobrança',
      }),
    );

    expect(
      screen.getByRole('dialog', { name: 'Dados de cobrança' }),
    ).toBeVisible();
  });

  it('reads Nada a pagar on a R$ 0 Bill and on a forgiven one, with its reason, never offering Pagar agora', async () => {
    billing = {
      ...billing,
      currentBill: bill({
        standing: 'nothing-to-pay',
        forgivenReason: 'below_minimum',
        totalCentavos: 450,
        canPay: false,
      }),
    };
    open();

    const region = await current();
    expect(within(region).getByTestId('bill-standing')).toHaveTextContent(
      'Nada a pagar',
    );
    expect(region).toHaveTextContent(
      'Abaixo do valor mínimo de cobrança: esta fatura não é cobrada.',
    );
    // The state's name is one catalog entry, the badge's: an answer changes one string.
    expect(within(region).getAllByText(/Nada a pagar/)).toHaveLength(1);
    expect(
      within(region).queryByRole('button', { name: 'Pagar agora' }),
    ).toBeNull();
  });

  it('reads Dispensada on a waived Bill, with its amount and reason and no payment', async () => {
    billing = {
      ...billing,
      currentBill: bill({
        standing: 'nothing-to-pay',
        forgivenReason: 'waived',
        totalCentavos: 9900,
        canPay: false,
      }),
    };
    open();

    const region = await current();
    expect(within(region).getByTestId('bill-standing')).toHaveTextContent(
      'Dispensada',
    );
    expect(region).toHaveTextContent('TotalR$ 99,00');
    expect(region).toHaveTextContent('Esta fatura foi dispensada.');
    expect(region).not.toHaveTextContent('Nada a pagar');
    expect(within(region).queryByRole('button')).toBeNull();
    expect(region).not.toHaveTextContent('Nota fiscal');
  });

  const nextBill = (given: Partial<PreviewNextBill200>) =>
    mswServer.use(
      http.post(`${API}/church-settings/modules/next-bill`, () =>
        HttpResponse.json({ ...BILL, ...given }),
      ),
    );
  const TRIAL_NOTE = {
    module: 'scheduling',
    chargeableFrom: '2027-01-20',
    firstBillOn: '2027-02-01',
  };

  it.each([
    [
      'the next Bill’s day and amount',
      { totalCentavos: 9900 },
      'A próxima fatura sai em 01/01: R$ 99,00.',
    ],
    [
      'when charging starts and the price at the Church’s size',
      { notes: [TRIAL_NOTE] },
      'A cobrança começa na fatura de 01/02: R$ 99/mês.',
    ],
    [
      'only when charging starts, with no price in effect',
      { notes: [TRIAL_NOTE], listPrices: [] },
      'A cobrança começa na fatura de 01/02.',
    ],
  ])('with nothing due says Nada a pagar agora and %s', async (_what, given, text) => {
    billing = {
      ...billing,
      currentBill: null,
      billCounts: { ...billing.billCounts, open: 0, overdue: 0 },
    };
    nextBill(given);
    open();

    const region = await current();
    await waitFor(() =>
      expect(region).toHaveTextContent(`Fatura atualNada a pagar agora${text}`),
    );
    expect(within(region).queryByRole('button')).toBeNull();
  });

  it.each([
    'paid',
    'nothing-to-pay',
  ] as const)('says so on a %s Bill too, with what comes next', async (standing) => {
    billing = {
      ...billing,
      currentBill: bill({ standing, canPay: false }),
      billCounts: { ...billing.billCounts, open: 0, overdue: 0 },
    };
    nextBill({ totalCentavos: 9900 });
    open();

    const region = await current();
    await waitFor(() =>
      expect(region).toHaveTextContent(
        'Nada a pagar agora. A próxima fatura sai em 01/01: R$ 99,00.',
      ),
    );
  });

  it.each([
    ['still to come', '2099-01-10', false],
    ['past', '2020-01-10', true],
  ])('names a paid Bill’s due day only once past: %s', async (_, dueOn, isNamed) => {
    billing = {
      ...billing,
      currentBill: bill({ standing: 'paid', canPay: false, dueOn }),
    };
    open();

    const { textContent } = await current();
    expect(/venc(e|eu) em/.test(textContent ?? '')).toBe(isNamed);
  });

  it('does not say so on a paid Bill while another is unpaid', async () => {
    billing = {
      ...billing,
      currentBill: bill({ standing: 'paid', canPay: false }),
      billCounts: { ...billing.billCounts, open: 1, overdue: 0 },
    };
    open();

    expect(await current()).not.toHaveTextContent('Nada a pagar agora');
  });

  it('names no boleto or card while automatic Pix is on', async () => {
    billing = {
      ...billing,
      paymentMethod: 'pix-automatic',
      pixAutomatic: 'active',
    };
    open();

    const region = await current();
    expect(
      await within(region).findByRole('button', { name: 'Pagar agora' }),
    ).toBeVisible();
    expect(region).not.toHaveTextContent('Pix, boleto ou cartão');
  });

  it('never says Nada a pagar with an older Bill unpaid', async () => {
    billing = {
      ...billing,
      currentBill: null,
      billCounts: { ...billing.billCounts, open: 1, overdue: 0 },
    };
    open();

    expect(await current()).toHaveTextContent(
      'Fatura atualNão há fatura neste mês.',
    );
  });

  it('reads venceu em once the due day is over, and vence em on the due day itself', async () => {
    vi.setSystemTime(new Date('2026-11-10T15:00:00.000Z'));
    const first = open();
    expect(await current()).toHaveTextContent(
      'Emitida em 01/11 · vence em 10/11',
    );
    first.unmount();
    queryClient.clear();

    vi.setSystemTime(new Date('2026-11-11T15:00:00.000Z'));
    billing = { ...billing, currentBill: bill({ standing: 'overdue' }) };
    open();
    expect(await current()).toHaveTextContent(
      'Emitida em 01/11 · venceu em 10/11',
    );
  });

  it('says a boleto can still be confirming, only on an open Bill past its due day', async () => {
    vi.setSystemTime(new Date('2026-11-10T15:00:00.000Z'));
    const first = open();
    expect(await current()).not.toHaveTextContent(m.billing_bill_clearing());
    first.unmount();
    queryClient.clear();

    vi.setSystemTime(new Date('2026-11-11T15:00:00.000Z'));
    open();
    expect(await current()).toHaveTextContent(m.billing_bill_clearing());
  });

  it.each([
    ['open', true],
    ['overdue', true],
    ['paid', false],
    ['no-payer', false],
  ] as const)('on a %s Bill that cannot be paid yet, says the payment is being prepared: %s', async (standing, says) => {
    // With no billing details saved, a late Bill waits for those instead.
    profile = SAVED;
    billing = { ...billing, currentBill: bill({ standing, canPay: false }) };
    open();

    const region = await current();
    expect(
      region.textContent?.includes(
        'O pagamento está sendo preparado. Tente de novo em alguns minutos.',
      ),
    ).toBe(says);
    expect(
      within(region).queryByRole('button', { name: 'Pagar agora' }),
    ).toBeNull();
  });

  it('with billing off, says no payment is being prepared (#1912)', async () => {
    billing = {
      ...billing,
      isBillingOff: true,
      currentBill: bill({ standing: 'open', canPay: false }),
    };
    open();

    const region = await current();
    expect(region).toHaveTextContent('Em aberto');
    expect(within(region).queryByTestId('current-bill-preparing')).toBeNull();
    expect(
      within(region).queryByRole('button', { name: 'Pagar agora' }),
    ).toBeNull();
  });
});

describe('a Bill that is in the overdue alert (#1984)', () => {
  const overdue = () => bill({ standing: 'overdue' });

  it('leaves the asking to the alert’s Pagar agora when it has no payer', async () => {
    mswServer.use(standing());
    billing = {
      ...billing,
      currentBill: bill({ standing: 'no-payer', canPay: false }),
    };
    open();

    await screen.findByTestId('overdue-bill');
    expect(
      within(await screen.findByTestId('current-bill')).queryByRole('button'),
    ).toBeNull();
  });

  it('reads Atrasada with no payer too, and the alert alone asks for the details', async () => {
    mswServer.use(standing());
    billing = {
      ...billing,
      currentBill: bill({ standing: 'overdue', canPay: false }),
    };
    open();

    await screen.findByTestId('overdue-bill');
    const region = await screen.findByTestId('current-bill');
    expect(within(region).getByTestId('bill-standing')).toHaveTextContent(
      'Atrasada',
    );
    expect(within(region).queryByTestId('current-bill-preparing')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Adicionar/ })).toBeNull();
  });

  const standing = () => standingOf(overdue().id);

  it('has its one Pagar agora in the alert, not on Fatura atual', async () => {
    mswServer.use(standing());
    billing = { ...billing, currentBill: overdue() };
    open();

    await screen.findByTestId('overdue-bill');
    const region = await screen.findByTestId('current-bill');

    expect(screen.getAllByRole('button', { name: 'Pagar agora' })).toHaveLength(
      1,
    );
    expect(
      within(region).queryByRole('button', { name: 'Pagar agora' }),
    ).toBeNull();
  });

  it('gets its eye and no ⋯ menu among the past Bills', async () => {
    mswServer.use(standing());
    pastPages = {
      '': { bills: [overdue()], showsServiceInvoices: false },
    };
    open();

    await screen.findByTestId('overdue-bill');
    const grid = await screen.findByRole('grid', {
      name: m.billing_past_title(),
    });

    expect(within(grid).getAllByRole('button')).toEqual([
      within(grid).getByRole('button', { name: /^Ver / }),
    ]);
  });
});

describe('the page lands at once', () => {
  it('shows one placeholder until the last part above the history is read', async () => {
    let answer = () => {};
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    mswServer.use(
      http.get(`${API}/billing/standing`, async () => {
        await held;
      }),
    );
    open();

    // The Bill is already read; its panel still waits, hidden, for the rest.
    const bill = await screen.findByTestId('current-bill');
    expect(bill.closest('.hidden')).not.toBeNull();
    expect(screen.queryByTestId('billing-open-chip')).toBeNull();

    answer();
    await screen.findByTestId('billing-open-chip');
    expect(bill.closest('.hidden')).toBeNull();
  });

  it('stops waiting after five seconds for a read that never answers', async () => {
    mswServer.use(
      http.post(`${API}/church-settings/modules/next-bill`, () =>
        delay('infinite'),
      ),
    );
    open();
    const bill = await screen.findByTestId('current-bill');
    expect(bill.closest('.hidden')).not.toBeNull();

    await waitFor(() => expect(bill.closest('.hidden')).toBeNull(), {
      timeout: 8_000,
    });
    expect(
      within(bill).getByRole('button', { name: 'Pagar agora' }),
    ).toBeVisible();
  }, 15_000);

  it('reads each part once, however many panels show it', async () => {
    const reads: string[] = [];
    const count = ({ request }: { request: Request }) => {
      reads.push(new URL(request.url).pathname);
    };
    mswServer.events.on('request:start', count);
    open();
    await screen.findByTestId('billing-open-chip');
    await screen.findByText(m.next_bill_total());
    mswServer.events.removeListener('request:start', count);

    const readsOf = (end: string) => reads.filter((url) => url.endsWith(end));
    for (const end of [
      '/billing',
      '/billing/profile',
      '/billing/standing',
      '/next-bill',
    ]) {
      expect(readsOf(end), end).toHaveLength(1);
    }
  });
});

describe('a panel that is loading or failed (#1984)', () => {
  it.each([
    { read: 'billing', title: () => m.billing_current_title() },
    { read: 'billing/profile', title: () => m.billing_profile_title() },
  ])('keeps its heading around the retry: $read', async ({ read, title }) => {
    mswServer.use(
      http.get(`${API}/${read}`, () =>
        HttpResponse.json(
          { error: 'INTERNAL', message: 'falhou' },
          { status: 500 },
        ),
      ),
    );
    open();

    const region = await screen.findByRole('region', { name: title() });

    expect(
      await within(region).findByRole(
        'button',
        { name: m.event_templates_retry() },
        { timeout: 10_000 },
      ),
    ).toBeVisible();
  });
});

describe('Enviar para quem paga, inside Pagar agora (#2007)', () => {
  const CHURCH_NAME = 'Ministério Semente';
  const TEXT = `${CHURCH_NAME}: fatura de Novembro 2026, R$\u00a099,00, vence em 10/11. Para pagar no site do Asaas: ${PAYMENT.cardPageUrl}`;

  const stub = (name: 'share' | 'clipboard', value: unknown) =>
    Object.defineProperty(navigator, name, { value, configurable: true });

  /** user-event sets its own clipboard, so the stubs come after its setup. */
  const send = async ({
    share,
    writeText,
    name = 'Enviar para quem paga',
  }: {
    share?: () => Promise<void>;
    writeText: () => Promise<void>;
    name?: string;
  }) => {
    const user = userEvent.setup();
    stub('share', share);
    stub('clipboard', { writeText });
    open();
    await user.click(
      within(await screen.findByTestId('current-bill')).getByRole('button', {
        name: m.billing_pay_now(),
      }),
    );
    await user.click(await screen.findByRole('button', { name }));
  };

  const ok = () => vi.fn().mockResolvedValue(undefined);
  const refusing = (name: string) =>
    vi.fn().mockRejectedValue(new DOMException('no', name));

  const churchNamed = (name: string | null) =>
    mswServer.use(
      http.get(`${API}/active-church/options`, () =>
        HttpResponse.json({
          churches: name ? [{ churchId: DEFAULT_CHURCH_ID, name }] : [],
        }),
      ),
    );

  beforeEach(() => churchNamed(CHURCH_NAME));
  afterEach(() => stub('share', undefined));

  it('is beside Pagar agora on Fatura atual, reading the payment only on the press', async () => {
    const user = userEvent.setup();
    const writeText = ok();
    stub('clipboard', { writeText });
    let reads = 0;
    mswServer.events.on('request:start', ({ request }) => {
      if (/\/billing\/bills\/.+\/payment$/.test(request.url)) reads += 1;
    });
    open();
    const button = await within(
      await screen.findByTestId('current-bill'),
    ).findByRole('button', { name: 'Enviar para quem paga' });
    expect(reads).toBe(0);
    await user.click(button);

    await waitFor(() =>
      expect(writeText).toHaveBeenCalledExactlyOnceWith(TEXT),
    );
    expect(reads).toBe(1);
  });

  it('says why nothing is sent for a Bill with no payment page yet', async () => {
    const user = userEvent.setup();
    const writeText = ok();
    stub('clipboard', { writeText });
    payment = { ...PAYMENT, cardPageUrl: null };
    open();
    await user.click(
      await within(await screen.findByTestId('current-bill')).findByRole(
        'button',
        { name: 'Enviar para quem paga' },
      ),
    );

    expect(await screen.findByText(m.billing_pay_send_no_page())).toBeVisible();
    expect(writeText).not.toHaveBeenCalled();
  });

  it('is not offered while the Church’s name is unknown', async () => {
    churchNamed(null);
    open();
    await userEvent.setup().click(
      within(await screen.findByTestId('current-bill')).getByRole('button', {
        name: 'Pagar agora',
      }),
    );

    expect(await screen.findByTestId('pix-code')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Enviar para quem paga' }),
    ).toBeNull();
  });

  it('opens the share sheet with the amount, the due day and the payment page', async () => {
    const [share, writeText] = [ok(), ok()];
    await send({ share, writeText });

    expect(share).toHaveBeenCalledExactlyOnceWith({ text: TEXT });
    expect(writeText).not.toHaveBeenCalled();
  });

  it('says nothing when the person closes the share sheet', async () => {
    const writeText = ok();
    await send({ share: refusing('AbortError'), writeText });

    expect(writeText).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([
    ['there is no share sheet', undefined],
    ['the share sheet is refused', refusing('NotAllowedError')],
  ])('copies the text and says so where %s', async (_when, share) => {
    const writeText = ok();
    await send({ share, writeText });

    expect(writeText).toHaveBeenCalledExactlyOnceWith(TEXT);
    expect(
      await screen.findByText('Texto copiado. Cole na conversa com quem paga.'),
    ).toBeVisible();
  });

  it('shows the text to copy by hand where the clipboard refuses', async () => {
    await send({ writeText: refusing('NotAllowedError') });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível copiar.');
    expect(within(alert).getByTestId('send-bill-text').textContent).toBe(TEXT);
  });

  it('says venceu em on an overdue Bill, and stays where there is no boleto', async () => {
    vi.setSystemTime(new Date('2026-11-11T15:00:00.000Z'));
    billing = { ...billing, currentBill: bill({ standing: 'overdue' }) };
    payment = { ...PAYMENT, boleto: null };
    const writeText = ok();
    await send({ writeText });

    expect(writeText).toHaveBeenCalledWith(
      TEXT.replace('vence em', 'venceu em'),
    );
  });

  it('reads in English', async () => {
    overwriteGetLocale(() => 'en');
    const writeText = ok();
    await send({ writeText, name: 'Send to whoever pays' });

    expect(writeText).toHaveBeenCalledWith(
      expect.stringMatching(
        /^Ministério Semente: bill for November 2026, .*99.*, due on .+\. To pay on the Asaas website: https:\/\/sandbox\.asaas\.com\/i\/1790$/,
      ),
    );
    expect(
      await screen.findByText(
        'Text copied. Paste it in a message to whoever pays.',
      ),
    ).toBeVisible();
  });

  it('is not offered without a payment page, nor for a Bill that can’t be paid', async () => {
    const user = userEvent.setup();
    payment = { ...PAYMENT, cardPageUrl: null };
    open();
    await user.click(
      within(await screen.findByTestId('current-bill')).getByRole('button', {
        name: 'Pagar agora',
      }),
    );
    expect(await screen.findByTestId('pix-code')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Enviar para quem paga' }),
    ).toBeNull();

    paymentRefusal = { status: 409, error: 'BILL_NOT_PAYABLE' };
    payment = PAYMENT;
    await queryClient.refetchQueries({ queryKey: ['bill-payment'] });
    expect(await screen.findByTestId('pay-now-not-payable')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Enviar para quem paga' }),
    ).toBeNull();
  });
});

describe('the Pagar agora dialog', () => {
  const openDialog = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(
      within(await screen.findByTestId('current-bill')).getByRole('button', {
        name: 'Pagar agora',
      }),
    );
    return screen.findByRole('dialog');
  };

  it('gives the amount and due day, Pix with its QR, the boleto line and the card page', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    open();

    await user.click(
      within(await screen.findByTestId('current-bill')).getByRole('button', {
        name: 'Pagar agora',
      }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Pagar a fatura de Novembro 2026',
    });
    expect(dialog).toHaveTextContent('R$ 99,00 · vence em 10/11');
    expect(
      await within(dialog).findByRole('img', { name: 'QR code do Pix' }),
    ).toHaveAttribute('src', 'data:image/png;base64,iVBORw0KGgo=');
    // One way at a time (#2058).
    expect(within(dialog).queryByTestId('boleto-line')).toBeNull();
    // Shown as text too, to select by hand where the copy button can't write.
    expect(dialog).toHaveTextContent(
      'Código Pix copia e colaPIX-COPIA-E-COLA-1790',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Copiar Pix copia e cola' }),
    );
    expect(writeText).toHaveBeenCalledWith('PIX-COPIA-E-COLA-1790');
    expect(
      await screen.findByText(
        'Código copiado. Abra o app do banco e cole em Pix copia e cola.',
      ),
    ).toBeVisible();
    // The button says so too.
    expect(
      within(dialog).getByRole('button', { name: 'Copiado' }),
    ).toBeVisible();

    await user.click(within(dialog).getByRole('tab', { name: 'Boleto' }));
    expect(within(dialog).queryByTestId('pix-code')).toBeNull();
    expect(within(dialog).getByTestId('boleto-line')).toHaveTextContent(
      BOLETO.line,
    );
    expect(
      within(dialog).getByRole('link', { name: 'Baixar boleto (PDF)' }),
    ).toHaveAttribute('href', BOLETO.pdfUrl);
    await user.click(
      within(dialog).getByRole('button', { name: 'Copiar linha digitável' }),
    );
    expect(writeText).toHaveBeenLastCalledWith(BOLETO.line);
    expect(
      await screen.findByText(
        'Linha digitável copiada. Abra o app do banco e cole em pagar boleto.',
      ),
    ).toBeVisible();
    await user.click(within(dialog).getByRole('tab', { name: 'Cartão' }));
    expect(
      within(dialog).getByRole('link', {
        name: 'Pagar no site do Asaas (abre em uma nova aba)',
      }),
    ).toHaveAttribute('href', PAYMENT.cardPageUrl);
    expect(dialog).toHaveTextContent(
      `Aguardando pagamento${m.billing_pay_next()}`,
    );
    expect(paymentReads).toEqual([bill().id]);
  });

  it('names the payment company on Cartão', async () => {
    const user = userEvent.setup();
    open();
    const named = await openDialog(user);
    await user.click(await within(named).findByRole('tab', { name: 'Cartão' }));
    expect(named).toHaveTextContent(
      'Você coloca os dados do cartão no site do Asaas, a empresa que recebe os pagamentos por nós.',
    );
  });

  it('stays generic on Cartão with a provider that has no name to give', async () => {
    const user = userEvent.setup();
    payment = { ...PAYMENT, provider: 'fake' };
    open();
    const generic = await openDialog(user);
    await user.click(
      await within(generic).findByRole('tab', { name: 'Cartão' }),
    );
    expect(generic).toHaveTextContent(
      'O pagamento com cartão é feito em outra página.',
    );
    expect(
      within(generic).getByRole('link', {
        name: 'Pagar com cartão (abre em uma nova aba)',
      }),
    ).toHaveAttribute('href', PAYMENT.cardPageUrl);
  });

  it('shows no Baixar boleto nor Pagar com cartão when the provider gives neither', async () => {
    const user = userEvent.setup();
    payment = {
      ...PAYMENT,
      boleto: { ...BOLETO, pdfUrl: null },
      cardPageUrl: null,
    };
    open();

    await user.click(
      within(await screen.findByTestId('current-bill')).getByRole('button', {
        name: 'Pagar agora',
      }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.click(
      await within(dialog).findByRole('tab', { name: 'Boleto' }),
    );
    expect(within(dialog).getByTestId('boleto-line')).toBeVisible();
    expect(within(dialog).queryByRole('tab', { name: 'Cartão' })).toBeNull();
    expect(within(dialog).queryByRole('link')).toBeNull();
  });

  it('shows no boleto part for a Pix Automático charge, which is Pix only', async () => {
    const user = userEvent.setup();
    payment = { ...PAYMENT, boleto: null };
    open();

    const dialog = await openDialog(user);
    expect(
      await within(dialog).findByRole('img', { name: 'QR code do Pix' }),
    ).toBeVisible();
    expect(within(dialog).queryByRole('tab', { name: 'Boleto' })).toBeNull();
    await user.click(within(dialog).getByRole('tab', { name: 'Cartão' }));
    expect(
      within(dialog).getByRole('link', {
        name: 'Pagar no site do Asaas (abre em uma nova aba)',
      }),
    ).toHaveAttribute('href', PAYMENT.cardPageUrl);
  });

  it('reads venceu em on an overdue Bill', async () => {
    vi.setSystemTime(new Date('2026-11-11T15:00:00.000Z'));
    billing = { ...billing, currentBill: bill({ standing: 'overdue' }) };
    open();

    expect(await openDialog(userEvent.setup())).toHaveTextContent(
      'R$ 99,00 · venceu em 10/11',
    );
  });

  /** Through the late Bill's own window: the alert's button needs the app shell. */
  const openLate = async (facts?: object) => {
    const user = userEvent.setup();
    const late = bill({ standing: 'overdue' });
    mswServer.use(standingOf(late.id, facts));
    pastPages = { '': { bills: [late], showsServiceInvoices: false } };
    open();
    await screen.findByTestId('overdue-bill');
    const table = await screen.findByRole('grid', {
      name: m.billing_past_title(),
    });
    await user.click(within(table).getByRole('button', { name: /^Ver / }));
    const viewed = await screen.findByTestId('past-bill-window');
    await user.click(
      within(viewed).getByRole('button', { name: 'Pagar agora' }),
    );
    const dialog = await screen.findByTestId('pay-now-dialog');
    expect(await within(dialog).findByTestId('pix-code')).toBeVisible();
    expect(dialog).toHaveTextContent(m.billing_pay_pix_how());
    await user.click(within(dialog).getByRole('tab', { name: 'Boleto' }));
    return dialog;
  };

  it('says the day a boleto must be confirmed by, only while a late Bill can still lock (#2058)', async () => {
    const dialog = await openLate();
    expect(dialog).toHaveTextContent(
      'Ele precisa ser confirmado antes de 16/11, ou os módulos pagos ficam só para consulta.',
    );
  });

  it('names no such day with nothing left to lock (#2058)', async () => {
    const dialog = await openLate({ nothingToLock: true });
    expect(dialog).toHaveTextContent('O boleto pode levar alguns dias úteis');
    expect(dialog).not.toHaveTextContent('Ele precisa ser confirmado');
  });

  it('names no such day once the modules are locked (#2058)', async () => {
    caller = { ...caller, schedulingLocked: true };
    expect(await openLate()).not.toHaveTextContent(
      'Ele precisa ser confirmado',
    );
  });

  it('says the codes no longer work once a read answers that the Bill cannot be paid', async () => {
    open();
    const dialog = await openDialog(userEvent.setup());
    expect(await within(dialog).findByTestId('pix-code')).toBeVisible();

    // Back from the bank app: the Bill is paid now.
    paymentRefusal = { status: 409, error: 'BILL_NOT_PAYABLE' };
    await queryClient.refetchQueries({ queryKey: ['bill-payment'] });

    expect(
      await within(dialog).findByText(m.billing_pay_codes_gone()),
    ).toBeVisible();
    expect(within(dialog).queryByTestId('pix-code')).toBeNull();
    expect(within(dialog).queryByRole('tab')).toBeNull();
    expect(within(dialog).queryByRole('img')).toBeNull();
  });

  it('gives the server’s message where no code was shown yet', async () => {
    paymentRefusal = { status: 409, error: 'BILL_NOT_PAYABLE' };
    open();
    const dialog = await openDialog(userEvent.setup());

    expect(await within(dialog).findByText('do servidor')).toBeVisible();
  });

  it('keeps the codes when a later read fails for any other reason', async () => {
    open();
    const dialog = await openDialog(userEvent.setup());
    expect(await within(dialog).findByTestId('pix-code')).toBeVisible();

    paymentRefusal = { status: 500, error: 'INTERNAL_SERVER_ERROR' };
    await queryClient.refetchQueries({ queryKey: ['bill-payment'] });

    await waitFor(() => expect(paymentReads).toHaveLength(2));
    expect(within(dialog).getByTestId('pix-code')).toHaveTextContent(
      'PIX-COPIA-E-COLA-1790',
    );
    expect(within(dialog).getByRole('tab', { name: 'Boleto' })).toBeVisible();
  });

  it('reads Fatura atual and Faturas anteriores again once closed', async () => {
    const user = userEvent.setup();
    open();
    const dialog = await openDialog(user);
    await within(dialog).findByTestId('pix-code');
    const before = { billingReads, pastReads };

    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => {
      expect(billingReads).toBe(before.billingReads + 1);
      expect(pastReads).toBe(before.pastReads + 1);
    });
  });
});

describe('Pagar agora notices the payment by itself (#2040)', () => {
  const POLL_MS = 5_000;
  /**
   * Waits until this many reads were answered, and fails on one more. Not
   * waitFor: it looks again by setInterval, which stands still where a test
   * fakes it. Answered, not only asked: a tick or a refetch during a read
   * starts no other.
   */
  const readsAnswered = async (count: number) => {
    const deadline = performance.now() + 5_000;
    await act(async () => {
      do {
        await new Promise((resolve) => setTimeout(resolve, 5));
      } while (
        (statusReads.length < count ||
          queryClient.isFetching({ queryKey: ['bill-status'] }) > 0) &&
        performance.now() < deadline
      );
    });
    expect(statusReads).toHaveLength(count);
    expect(queryClient.isFetching({ queryKey: ['bill-status'] })).toBe(0);
  };
  const openDialog = async () => {
    await userEvent.click(
      within(await screen.findByTestId('current-bill')).getByRole('button', {
        name: 'Pagar agora',
      }),
    );
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByTestId('pix-code');
    await readsAnswered(1);
    return dialog;
  };
  /** Our server learns of the payment: what every later read answers. */
  const pay = () => {
    billStatus = 'paid';
    billing = {
      ...billing,
      currentBill: bill({
        standing: 'paid',
        paidOn: '2026-11-05',
        canPay: false,
      }),
    };
  };
  const askAgain = () =>
    act(() => queryClient.refetchQueries({ queryKey: ['bill-status'] }));

  afterEach(() => focusManager.setFocused(undefined));

  it('says Pagamento confirmado in place of the codes, and the page behind follows', async () => {
    open();
    const dialog = await openDialog();
    // There before the payment, so a screen reader reads out what comes in.
    const region = within(dialog).getByTestId('payment-confirmed');
    expect(region).toHaveAttribute('role', 'status');
    expect(region).toBeEmptyDOMElement();
    const before = { billingReads, pastReads };

    pay();
    await askAgain();

    await waitFor(() =>
      expect(region).toHaveTextContent(
        'Pagamento confirmadoA fatura de Novembro 2026 está paga.',
      ),
    );
    expect(within(dialog).queryByTestId('pix-code')).toBeNull();
    expect(within(dialog).queryByRole('tab')).toBeNull();
    expect(dialog).not.toHaveTextContent('Aguardando pagamento');
    expect(statusReads).toEqual([bill().id, bill().id]);
    const current = screen.getByTestId('current-bill');
    await waitFor(() => expect(current).toHaveTextContent('Paga em 05/11'));
    expect(billingReads).toBe(before.billingReads + 1);
    expect(pastReads).toBe(before.pastReads + 1);
    // Nothing left to pay, but the window stays until the person closes it.
    expect(dialog).toBeVisible();
    expect(dialog).not.toHaveTextContent(/vence/);

    await userEvent.click(
      within(region).getByRole('button', { name: 'Fechar' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(
      within(current).queryByRole('button', { name: 'Pagar agora' }),
    ).toBeNull();
  });

  it('keeps the focus in the window when the button that had it goes with the codes', async () => {
    open();
    const dialog = await openDialog();
    within(dialog)
      .getByRole('button', { name: 'Copiar Pix copia e cola' })
      .focus();

    pay();
    await askAgain();

    await within(dialog).findByText('Pagamento confirmado');
    await waitFor(() =>
      expect(dialog).toContainElement(document.activeElement as HTMLElement),
    );
  });

  it('asks every 5 seconds, not in a hidden tab, and no more once closed', async () => {
    open();
    await screen.findByTestId('current-bill');
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    const dialog = await openDialog();

    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    await readsAnswered(2);
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    await readsAnswered(3);

    focusManager.setFocused(false);
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS * 3));
    await readsAnswered(3);

    // Back from the bank's app: asked at once.
    act(() => focusManager.setFocused(true));
    await readsAnswered(4);

    await userEvent.click(
      within(dialog).getByRole('button', { name: /fechar|close/i }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS * 3));
    await readsAnswered(4);
  });

  it('stops asking once the Bill is paid, and after ten minutes unpaid', async () => {
    const TEN_MINUTES_OF_READS = 120;
    open();
    await screen.findByTestId('current-bill');
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    const dialog = await openDialog();
    for (let reads = 2; reads <= TEN_MINUTES_OF_READS; reads += 1) {
      await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
      await readsAnswered(reads);
    }
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS * 3));
    await readsAnswered(TEN_MINUTES_OF_READS);
    expect(within(dialog).getByTestId('pix-code')).toBeVisible();

    pay();
    await askAgain();
    await within(dialog).findByText('Pagamento confirmado');
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS * 3));
    act(() => focusManager.setFocused(false));
    act(() => focusManager.setFocused(true));
    await readsAnswered(TEN_MINUTES_OF_READS + 1);
  });

  it('keeps the codes and says nothing when it can’t ask', async () => {
    billStatus = null;
    open();
    await userEvent.click(
      within(await screen.findByTestId('current-bill')).getByRole('button', {
        name: 'Pagar agora',
      }),
    );
    const dialog = await screen.findByRole('dialog');

    expect(await within(dialog).findByTestId('pix-code')).toBeVisible();
    await waitFor(() => expect(statusReads.length).toBeGreaterThan(0));
    expect(
      within(dialog).getByTestId('payment-confirmed'),
    ).toBeEmptyDOMElement();
  });

  it('takes the codes away when the Bill was forgiven meanwhile', async () => {
    open();
    const dialog = await openDialog();

    billStatus = 'forgiven';
    paymentRefusal = { status: 409, error: 'BILL_NOT_PAYABLE' };
    await askAgain();

    expect(
      await within(dialog).findByText(m.billing_pay_codes_gone()),
    ).toBeVisible();
    expect(within(dialog).queryByText('Pagamento confirmado')).toBeNull();
  });

  it('stays open from a past Bill’s row, which has nothing to pay any more', async () => {
    const past = {
      id: 'b0000000-0000-4000-8000-000000000010',
      month: '2026-10-01',
    };
    pastPages = {
      '': {
        showsServiceInvoices: false,
        bills: [bill({ ...past, standing: 'overdue' })],
      },
    };
    open();
    const grid = await screen.findByRole('grid', {
      name: m.billing_past_title(),
    });
    await userEvent.click(
      within(grid).getByRole('button', { name: 'Ações de Outubro 2026' }),
    );
    await userEvent.click(
      await screen.findByRole('menuitem', { name: 'Pagar agora' }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Pagar a fatura de Outubro 2026',
    });
    await within(dialog).findByTestId('pix-code');
    await readsAnswered(1);

    billStatus = 'paid';
    pastPages = {
      '': {
        showsServiceInvoices: false,
        bills: [
          bill({
            ...past,
            standing: 'paid',
            paidOn: '2026-11-05',
            canPay: false,
          }),
        ],
      },
    };
    await askAgain();

    await waitFor(() => expect(grid).toHaveTextContent('Paga em 05/11'));
    expect(dialog).toHaveTextContent(
      'Pagamento confirmadoA fatura de Outubro 2026 está paga.',
    );
  });
});

describe('alerts, payment method and the next Bill', () => {
  it('alerts that the count nears the next Member Range', async () => {
    billing = {
      ...billing,
      alerts: [
        {
          kind: 'approaching',
          nextRange: { from: 151, upTo: 500 },
          modules: [
            { module: 'scheduling', priceReais: 50, nextPriceReais: 99 },
          ],
        },
      ],
    };
    open();

    expect(
      await screen.findByTestId('range-alert-approaching'),
    ).toHaveTextContent(
      'A igreja está perto da próxima faixa de membrosCom mais alguns membros, a próxima fatura passa para a faixa de 151 a 500 membros.Escala de voluntários: de R$ 50 para R$ 99 por mês.',
    );
  });

  it('says nothing about money where the server gives no price', async () => {
    billing = {
      ...billing,
      alerts: [
        {
          kind: 'approaching',
          nextRange: { from: 151, upTo: 500 },
          modules: [],
        },
      ],
    };
    open();

    const alert = await screen.findByTestId('range-alert-approaching');
    expect(alert).not.toHaveTextContent('R$');
    expect(within(alert).queryByRole('list')).toBeNull();
  });

  it('alerts that the count moved into another Member Range', async () => {
    billing = {
      ...billing,
      alerts: [
        {
          kind: 'crossed',
          memberRange: { from: 151, upTo: 500 },
          previousRange: { from: 0, upTo: 150 },
        },
      ],
    };
    open();

    expect(await screen.findByTestId('range-alert-crossed')).toHaveTextContent(
      'A igreja mudou de faixaNeste mês a igreja está na faixa de 151 a 500 membros; no mês passado estava na faixa até 150 membros.',
    );
  });

  it('shows no Member Range alert while nothing needs attention', async () => {
    open();

    await screen.findByTestId('current-bill');
    expect(screen.queryByTestId('range-alert-approaching')).toBeNull();
    expect(screen.queryByTestId('range-alert-crossed')).toBeNull();
  });

  it('has no Forma de pagamento while the Pix Automático setting is off: there is nothing to choose', async () => {
    open();

    await screen.findByTestId('current-bill');
    expect(screen.queryByTestId('payment-method')).toBeNull();
  });

  it('opens every price from Faixa de preço, with the next Bill’s own read', async () => {
    open();

    const range = await screen.findByRole('region', { name: 'Faixa de preço' });
    await userEvent.click(within(range).getByRole('button'));

    const prices = within(
      await screen.findByTestId('module-prices-window'),
    ).getByRole('table');
    expect(prices).toHaveTextContent('R$ 50');
    expect(prices).toHaveTextContent('R$ 139');
  });
});

describe('Próxima fatura', () => {
  const NEXT_BILL = `${API}/church-settings/modules/next-bill`;
  const FULL_LINE = {
    module: 'scheduling',
    kind: 'full',
    days: 31,
    unitPriceReais: 99,
    amountCentavos: 9900,
  };
  const answer = (given: object) =>
    mswServer.use(
      http.post(NEXT_BILL, () =>
        HttpResponse.json({
          ...BILL,
          issuedOn: '2027-01-01',
          dueOn: '2027-01-10',
          lines: [],
          notes: [],
          totalCentavos: 0,
          ...given,
        }),
      ),
    );
  // The panel shows its title over a skeleton until the next Bill is read.
  const read = async () => {
    const region = await screen.findByRole('region', {
      name: 'Próxima fatura',
    });
    await within(region).findByText('Total');
    return region;
  };
  const total = (region: HTMLElement) =>
    within(region).getByText('Total').parentElement as HTMLElement;

  it('shows the Bill issued on the 1st, which can still change until then', async () => {
    answer({ lines: [FULL_LINE], totalCentavos: 9900 });
    open();

    const region = await read();
    expect(region).toHaveTextContent('Sai em 01/01 · vence em 10/01');
    expect(region).toHaveTextContent(
      'Escala de voluntáriosJaneiro 2027, mês inteiroR$ 99,00',
    );
    expect(total(region)).toHaveTextContent('TotalR$ 99,00');
    expect(region).toHaveTextContent(
      'O valor pode mudar se a igreja mudar de faixa de preço até o dia 1º.',
    );
  });

  it('adds the rest of this month for a Module turned on again after its Trial', async () => {
    answer({
      lines: [
        { ...FULL_LINE, kind: 'pro-rated', days: 13, amountCentavos: 4150 },
        FULL_LINE,
      ],
      totalCentavos: 14050,
    });
    open();

    const region = await read();
    expect(region).toHaveTextContent('19/12 a 31/12, proporcional (13 dias)');
    expect(total(region)).toHaveTextContent('TotalR$ 140,50');
  });

  it('says when charging starts for a Module still in its Trial', async () => {
    answer({
      notes: [
        {
          module: 'scheduling',
          chargeableFrom: '2027-01-20',
          firstBillOn: '2027-02-01',
        },
      ],
    });
    open();

    const region = await read();
    expect(region).toHaveTextContent(
      'Escala de voluntários está no período de teste até 19/01. A cobrança começa na fatura de 01/02.',
    );
    expect(total(region)).toHaveTextContent('TotalNada a pagar');
  });

  it('says when a Trial that ends before the 1st is over and the price after, once for its two lines', async () => {
    // Finance alone, who may not read the Modules: the Bill's own answer says it.
    answer({
      lines: [
        { ...FULL_LINE, kind: 'pro-rated', days: 12, amountCentavos: 3832 },
        FULL_LINE,
      ],
      runningTrials: [{ module: 'scheduling', lastDay: '2026-12-19' }],
      totalCentavos: 13732,
    });
    open();

    const region = await read();
    expect(
      within(region).getAllByText(
        'Em período de teste: grátis até 19/12. Depois, R$ 99/mês.',
      ),
    ).toHaveLength(1);
  });

  it('says a Trial that runs past the 1st in its note alone', async () => {
    answer({
      notes: [
        {
          module: 'scheduling',
          chargeableFrom: '2027-01-20',
          firstBillOn: '2027-02-01',
        },
      ],
      runningTrials: [{ module: 'scheduling', lastDay: '2027-01-19' }],
    });
    open();

    const region = await read();
    expect(region).toHaveTextContent('está no período de teste até 19/01');
    expect(region).not.toHaveTextContent('Em período de teste');
  });

  it('names the days a locked Module is charged, up to the day before its Lock (O3)', async () => {
    // #1809's O3 example: a Trial over on 04/01 and a Lock on 25/01.
    answer({
      issuedOn: '2027-02-01',
      dueOn: '2027-02-10',
      lines: [
        {
          ...FULL_LINE,
          kind: 'pro-rated',
          days: 20,
          amountCentavos: 6387,
          throughDay: '2027-01-24',
        },
      ],
      notes: [{ module: 'scheduling', locked: true }],
      totalCentavos: 6387,
    });
    open();

    const region = await read();
    expect(region).toHaveTextContent('05/01 a 24/01, proporcional (20 dias)');
    expect(total(region)).toHaveTextContent('TotalR$ 63,87');
  });

  it('says a locked Module stays off the Bill while it is read-only', async () => {
    answer({ notes: [{ module: 'scheduling', locked: true }] });
    open();

    const region = await read();
    expect(region).toHaveTextContent(
      'Escala de voluntários fica fora da fatura se ainda estiver só para consulta no dia 1º.',
    );
    expect(total(region)).toHaveTextContent('TotalNada a pagar');
  });
});

describe('Próxima fatura when no Bill comes, or a Module turns off (#2058)', () => {
  const answer = (given: Partial<PreviewNextBill200>) =>
    mswServer.use(
      http.post(`${API}/church-settings/modules/next-bill`, () =>
        HttpResponse.json({ ...BILL, ...given }),
      ),
    );
  const nextBill = () =>
    screen.findByRole('region', { name: 'Próxima fatura' });
  const LOCKED: PreviewNextBill200['notes'] = [
    { module: 'scheduling', locked: true },
  ];

  it.each<[string, Partial<PreviewNextBill200>, string]>([
    [
      'no paid Module is on',
      { noBillReason: 'no-module' },
      'Nenhuma fatura: nenhum módulo pago ligado.',
    ],
    [
      'the paid Modules are locked for one late Bill',
      { noBillReason: 'locked', overdueBills: 1, notes: LOCKED },
      'Nenhuma fatura em 01/01, a não ser que a fatura atrasada seja paga antes.',
    ],
    [
      'the paid Modules are locked for two late Bills',
      { noBillReason: 'locked', overdueBills: 2, notes: LOCKED },
      'Nenhuma fatura em 01/01, a não ser que as faturas atrasadas sejam pagas antes.',
    ],
    [
      'a running Event still holds the turn-off of a Module in its Trial',
      {
        noBillReason: 'turning-off',
        runningTrials: [{ module: 'scheduling', lastDay: '2026-12-19' }],
        turningOff: [{ module: 'scheduling', day: null }],
      },
      'Nenhuma fatura: nenhum módulo pago estará ligado no dia 1º.Escala de voluntários desliga quando o evento em andamento terminar.',
    ],
  ])('says only why while %s', async (_, given, text) => {
    answer(given);
    open();

    const region = await nextBill();
    await waitFor(() =>
      expect(region).toHaveTextContent(new RegExp(`^Próxima fatura${text}$`)),
    );
  });

  it('says the day a Module turns off, to Finance alone too', async () => {
    // `caller` sees the Bills and is no Admin: Módulos is closed to them.
    answer({ turningOff: [{ module: 'scheduling', day: '2027-01-01' }] });
    open();

    const region = await nextBill();
    expect(
      await within(region).findByText(
        'Escala de voluntários desliga depois de 31/12.',
      ),
    ).toBeVisible();
    // A R$ 0 Bill is still issued.
    expect(region).toHaveTextContent('Sai em 01/01 · vence em 10/01');
    expect(region).toHaveTextContent('TotalNada a pagar');
  });

  it('says it under a Courtesy too', async () => {
    answer({
      noBillReason: 'courtesy',
      turningOff: [{ module: 'scheduling', day: '2027-01-01' }],
    });
    open();

    const region = await nextBill();
    await waitFor(() =>
      expect(region).toHaveTextContent(
        /^Próxima faturaSem fatura durante a cortesia\.Escala de voluntários desliga depois de 31\/12\.$/,
      ),
    );
  });
});

describe('Pix Automático, with its setting on', () => {
  /** Pagar e ativar and Desativar requests; a refusal or failure set answers the next one. */
  let starts: number;
  let cancels: number;
  let startRefusal: string | null;
  /** While set, Pagar e ativar's request answers only once it settles. */
  let startHeld: Promise<void> | null;
  let cancelStatus: number;
  const START = `${API}/billing/pix-automatic`;

  beforeEach(() => {
    starts = 0;
    cancels = 0;
    startRefusal = null;
    startHeld = null;
    cancelStatus = 204;
    billing = { ...billing, pixAutomatic: 'not-set-up' };
    mswServer.use(
      http.post(START, async () => {
        starts += 1;
        await startHeld;
        if (startRefusal) {
          return HttpResponse.json(
            { error: startRefusal, message: 'Recusado pelo servidor.' },
            { status: 409 },
          );
        }
        billing = { ...billing, pixAutomatic: 'pending' };
        return HttpResponse.json({
          billId: bill().id,
          totalCentavos: 9900,
          pix: {
            copyPaste: 'PIX-AUTOMATICO-1793',
            qrImagePngBase64: 'iVBORw0KGgo=',
          },
        });
      }),
      http.delete(START, () => {
        cancels += 1;
        if (cancelStatus !== 204) {
          return HttpResponse.json(
            { error: 'SERVICE_UNAVAILABLE', message: 'Fora do ar.' },
            { status: cancelStatus },
          );
        }
        billing = {
          ...billing,
          paymentMethod: 'pix-or-boleto-monthly',
          pixAutomatic: 'not-set-up',
        };
        return new HttpResponse(null, { status: 204 });
      }),
    );
  });

  const option = () => screen.findByTestId('pix-automatic');
  const START_LABEL = 'Pagar e ativar Pix Automático';

  it.each([
    {
      state: 'not-set-up',
      method: 'Você paga cada fatura por Pix ou boleto',
      badge: null,
      detail: 'Você ativa ao pagar uma fatura pelo QR code',
      start: true,
      cancel: false,
    },
    {
      state: 'pending',
      method: 'Você paga cada fatura por Pix ou boleto',
      badge: 'Ainda não ativado',
      detail: 'e o banco confirma a autorização',
      start: true,
      cancel: true,
    },
    {
      state: 'active',
      method: 'Pix Automático: o banco paga cada fatura no vencimento',
      badge: 'Ativo',
      detail: 'Para voltar ao Pix ou boleto, desative.',
      start: false,
      cancel: true,
    },
    {
      state: 'stopped',
      method: 'Você paga cada fatura por Pix ou boleto',
      badge: 'Parou de funcionar',
      detail: 'O banco encerrou ou recusou a autorização.',
      start: true,
      cancel: false,
    },
  ] as const)('shows $state with its actions', async ({
    state,
    method,
    badge,
    detail,
    start,
    cancel,
  }) => {
    billing = {
      ...billing,
      paymentMethod:
        state === 'active' ? 'pix-automatic' : 'pix-or-boleto-monthly',
      pixAutomatic: state,
    };
    open();

    const shown = await option();
    expect(await screen.findByTestId('payment-method')).toHaveTextContent(
      method,
    );
    expect(shown).toHaveTextContent(detail);
    for (const label of ['Ainda não ativado', 'Ativo', 'Parou de funcionar']) {
      if (label === badge) {
        expect(within(shown).getByText(label)).toBeVisible();
      } else {
        expect(within(shown).queryByText(label)).toBeNull();
      }
    }
    expect(
      within(shown).queryByRole('button', { name: START_LABEL }) !== null,
    ).toBe(start);
    expect(
      within(shown).queryByRole('button', { name: 'Desativar' }) !== null,
    ).toBe(cancel);
  });

  it('offers no Pagar e ativar without a Bill that can be paid, saying when it is set up', async () => {
    billing = { ...billing, currentBill: bill({ canPay: false }) };
    open();

    const shown = await option();
    expect(shown).toHaveTextContent(
      'Você ativa o Pix Automático ao pagar a próxima fatura.',
    );
    expect(within(shown).queryByRole('button')).toBeNull();
  });

  it('offers only Desativar on a pending one without a Bill that can be paid', async () => {
    billing = {
      ...billing,
      currentBill: bill({ canPay: false }),
      pixAutomatic: 'pending',
    };
    open();

    const shown = await option();
    expect(within(shown).getByText('Ainda não ativado')).toBeVisible();
    expect(shown).not.toHaveTextContent('ao pagar a próxima fatura');
    expect(
      within(shown).queryByRole('button', { name: START_LABEL }),
    ).toBeNull();
    expect(
      within(shown).getByRole('button', { name: 'Desativar' }),
    ).toBeVisible();
  });

  it('tells a pending one that waits on a waived Bill to use the next one, once', async () => {
    billing = {
      ...billing,
      currentBill: bill({
        standing: 'nothing-to-pay',
        forgivenReason: 'waived',
        canPay: false,
      }),
      pixAutomatic: 'pending',
    };
    open();

    const shown = await option();
    expect(
      within(shown).getByText(
        'Você ativa o Pix Automático ao pagar a próxima fatura.',
      ),
    ).toBeVisible();
    expect(shown).not.toHaveTextContent('o banco confirma a autorização');
    expect(within(shown).getByText('Ainda não ativado')).toBeVisible();
    expect(
      within(shown).queryByRole('button', { name: START_LABEL }),
    ).toBeNull();
    expect(
      within(shown).getByRole('button', { name: 'Desativar' }),
    ).toBeVisible();
  });

  it('keeps telling a pending one on a paid Bill that it waits for the bank', async () => {
    billing = {
      ...billing,
      currentBill: bill({ standing: 'paid', canPay: false }),
      pixAutomatic: 'pending',
    };
    open();

    const shown = await option();
    expect(shown).toHaveTextContent('o banco confirma a autorização');
    expect(shown).not.toHaveTextContent('ao pagar a próxima fatura');
  });

  it('opens the QR code of startPixAutomatic from Pagar e ativar, then reads Faturamento again', async () => {
    const user = userEvent.setup();
    open();
    await user.click(
      within(await option()).getByRole('button', { name: START_LABEL }),
    );

    const dialog = await screen.findByRole('dialog', { name: START_LABEL });
    expect(
      await within(dialog).findByRole('img', { name: 'QR code do Pix' }),
    ).toHaveAttribute('src', 'data:image/png;base64,iVBORw0KGgo=');
    expect(within(dialog).getByTestId('pix-code')).toHaveTextContent(
      'PIX-AUTOMATICO-1793',
    );
    expect(dialog).toHaveTextContent('R$ 99,00: pague pelo QR code');
    expect(within(dialog).queryByTestId('boleto-line')).toBeNull();
    expect(starts).toBe(1);

    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText('Ainda não ativado')).toBeVisible();
    expect(starts).toBe(1);
  });

  it('reads Faturamento again when Pagar e ativar answers after its dialog was closed', async () => {
    let answer = () => {};
    startHeld = new Promise((resolve) => {
      answer = resolve;
    });
    const user = userEvent.setup();
    open();
    await user.click(
      within(await option()).getByRole('button', { name: START_LABEL }),
    );
    await screen.findByRole('dialog', { name: START_LABEL });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(starts).toBe(1);
    expect(within(await option()).queryByText('Ainda não ativado')).toBeNull();

    answer();

    expect(await screen.findByText('Ainda não ativado')).toBeVisible();
    expect(starts).toBe(1);
  });

  it("gives the server's sentence when Pagar e ativar is refused for good", async () => {
    startRefusal = 'PIX_AUTOMATIC_ACTIVE';
    const user = userEvent.setup();
    open();
    await user.click(
      within(await option()).getByRole('button', { name: START_LABEL }),
    );

    const dialog = await screen.findByRole('dialog', { name: START_LABEL });
    expect(
      await within(dialog).findByTestId('pix-automatic-refused'),
    ).toHaveTextContent('Recusado pelo servidor.');
    expect(within(dialog).queryByRole('img')).toBeNull();
  });

  it('calls cancelPixAutomatic from Desativar after its confirmation, then reads Faturamento again', async () => {
    billing = {
      ...billing,
      paymentMethod: 'pix-automatic',
      pixAutomatic: 'active',
    };
    const user = userEvent.setup();
    open();
    await user.click(
      within(await option()).getByRole('button', { name: 'Desativar' }),
    );

    const confirm = await screen.findByRole('alertdialog', {
      name: 'Desativar o Pix Automático?',
    });
    expect(confirm).toHaveTextContent(
      'A fatura em aberto, se houver, e as próximas voltam a ser pagas por você, por Pix ou boleto.',
    );
    expect(cancels).toBe(0);
    await user.click(
      within(confirm).getByRole('button', { name: 'Desativar' }),
    );

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(cancels).toBe(1);
    expect(await screen.findByText('Pix Automático desativado.')).toBeVisible();
    expect(await screen.findByTestId('payment-method')).toHaveTextContent(
      'Você paga cada fatura por Pix ou boleto',
    );
    expect(within(await option()).queryByText('Ativo')).toBeNull();
  });

  it('keeps Pix Automático on when Manter is chosen, and says so when Desativar fails', async () => {
    billing = { ...billing, pixAutomatic: 'pending' };
    cancelStatus = 503;
    const user = userEvent.setup();
    open();
    await user.click(
      within(await option()).getByRole('button', { name: 'Desativar' }),
    );
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Cancelar',
      }),
    );
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(cancels).toBe(0);

    await user.click(
      within(await option()).getByRole('button', { name: 'Desativar' }),
    );
    const confirm = await screen.findByRole('alertdialog');
    await user.click(
      within(confirm).getByRole('button', { name: 'Desativar' }),
    );

    expect(await within(confirm).findByRole('alert')).toHaveTextContent(
      'Não foi possível desativar. Fora do ar.',
    );
    expect(cancels).toBe(1);

    await user.click(within(confirm).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await user.click(
      within(await option()).getByRole('button', { name: 'Desativar' }),
    );
    expect(
      within(await screen.findByRole('alertdialog')).queryByRole('alert'),
    ).toBeNull();
    expect(cancels).toBe(1);
  });
});

describe('Faturas anteriores', () => {
  const table = () =>
    screen.findByRole('grid', { name: m.billing_past_title() });

  it.each([
    [820, ['Mês', 'Valor', 'Situação', 'Ações']],
    [1024, ['Mês', 'Valor', 'Situação', 'Nota fiscal', 'Ações']],
    [1280, ['Mês', 'Módulos', 'Valor', 'Situação', 'Nota fiscal', 'Ações']],
  ])('at %ipx has only the columns that leave room for the eye', async (width, names) => {
    atViewportWidth(width);
    pastPages = { '': { bills: [bill()], showsServiceInvoices: true } };
    open();

    expect(
      within(await table())
        .getAllByRole('columnheader')
        .map(({ textContent }) => textContent),
    ).toEqual(names);
  });

  it('lists the server’s pages in its order, with Pagar agora in the ⋯ menu only of a Bill that can be paid', async () => {
    const user = userEvent.setup();
    pastPages = {
      '': {
        showsServiceInvoices: false,
        bills: [
          bill({
            id: 'b0000000-0000-4000-8000-000000000010',
            month: '2026-10-01',
            dueOn: '2026-10-10',
            standing: 'overdue',
          }),
          bill({
            id: 'b0000000-0000-4000-8000-000000000009',
            month: '2026-09-01',
            standing: 'paid',
            paidOn: '2026-09-08',
            canPay: false,
          }),
        ],
        nextCursor: '2026-09-01',
      },
      '2026-09-01': {
        showsServiceInvoices: false,
        bills: [
          bill({
            id: 'b0000000-0000-4000-8000-000000000008',
            month: '2026-08-01',
            standing: 'no-payer',
            canPay: false,
          }),
          // Paid, with no day kept.
          bill({
            id: 'b0000000-0000-4000-8000-000000000007',
            month: '2026-07-01',
            standing: 'paid',
            canPay: false,
          }),
        ],
      },
    };
    open();

    const grid = await table();
    const rows = () => within(grid).getAllByRole('row').slice(1);
    expect(rows()).toHaveLength(2);
    expect(rows()[0]).toHaveTextContent(
      'Outubro 2026Escala de voluntáriosR$ 99,00Atrasada',
    );
    expect(rows()[1]).toHaveTextContent(
      /^Setembro 2026Escala de voluntáriosR\$ 99,00Paga em 08\/09$/,
    );
    expect(
      within(rows()[1] as HTMLElement)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Ver Setembro 2026']);
    await user.click(screen.getByRole('button', { name: 'Carregar mais' }));
    await waitFor(() => expect(rows()).toHaveLength(4));
    expect(rows()[3]).toHaveTextContent(
      /^Julho 2026Escala de voluntáriosR\$ 99,00Paga$/,
    );
    expect(rows()[2]).toHaveTextContent(
      'Agosto 2026Escala de voluntáriosR$ 99,00Sem dados de cobrança',
    );
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).toBeNull();

    await user.click(
      within(rows()[0] as HTMLElement).getByRole('button', {
        name: 'Ações de Outubro 2026',
      }),
    );
    await user.click(
      await screen.findByRole('menuitem', { name: 'Pagar agora' }),
    );
    await screen.findByRole('dialog', {
      name: 'Pagar a fatura de Outubro 2026',
    });
    await waitFor(() =>
      expect(paymentReads).toEqual(['b0000000-0000-4000-8000-000000000010']),
    );
  });

  it.each<[string, Partial<Bill>, string, string, string?]>([
    ['paid', { standing: 'paid', paidOn: '2026-10-08' }, 'Paga em 08/10', ''],
    ['paid with no day kept', { standing: 'paid' }, 'Paga', ''],
    [
      'late',
      { standing: 'overdue', canPay: true },
      'Atrasada',
      '',
      'FecharPagar agora',
    ],
    [
      'forgiven',
      { standing: 'nothing-to-pay', forgivenReason: 'waived' },
      'Dispensada',
      'Esta fatura foi dispensada.',
    ],
    [
      'below the minimum',
      { standing: 'nothing-to-pay', forgivenReason: 'below_minimum' },
      'Nada a pagar',
      'Abaixo do valor mínimo de cobrança: esta fatura não é cobrada.',
    ],
  ])('opens a Bill from its eye with its parts, dates and total: %s (#2058)', async (_, given, standing, reason, buttons = '') => {
    const user = userEvent.setup();
    const [full] = bill().lines;
    if (!full) throw new Error('The fixture has a line.');
    pastPages = {
      '': {
        showsServiceInvoices: false,
        bills: [
          bill({
            month: '2026-10-01',
            issuedAt: '2026-10-01T03:00:00.000Z',
            dueOn: '2026-10-10',
            canPay: false,
            totalCentavos: 11177,
            lines: [
              {
                ...full,
                kind: 'pro-rated',
                firstDay: '2026-09-27',
                lastDay: '2026-09-30',
                days: 4,
                amountCentavos: 1277,
              },
              { ...full, firstDay: '2026-10-01', lastDay: '2026-10-31' },
            ],
            ...given,
          }),
        ],
      },
    };
    open();
    const eye = await within(await table()).findByRole('button', {
      name: 'Ver Outubro 2026',
    });
    await user.click(eye);

    const dialog = await screen.findByRole('dialog', {
      name: 'Fatura de Outubro 2026',
    });
    expect(dialog).toHaveTextContent(
      `Fatura de Outubro 2026O que foi cobradoEscala de voluntários27/09 a 30/09, proporcional (4 dias)R$ 12,77Escala de voluntáriosOutubro 2026, mês inteiroR$ 99,00TotalR$ 111,77${reason}Situação${standing}Emitida em 01/10 · venceu em 10/10${buttons}`,
    );

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(eye).toHaveFocus();
  });

  it('pays an open Bill from its own window, also while the alert above asks for it (#2058)', async () => {
    const user = userEvent.setup();
    const late = bill({ standing: 'overdue' });
    mswServer.use(standingOf(late.id));
    pastPages = { '': { bills: [late], showsServiceInvoices: false } };
    open();
    const eye = await within(await table()).findByRole('button', {
      name: /^Ver /,
    });
    await user.click(eye);
    const viewed = await screen.findByTestId('past-bill-window');
    await user.click(
      within(viewed).getByRole('button', { name: 'Pagar agora' }),
    );

    expect(await screen.findByTestId('pay-now-dialog')).toBeVisible();
    await waitFor(() =>
      expect(screen.queryByTestId('past-bill-window')).toBeNull(),
    );
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(eye).toHaveFocus();
  });

  it.each([
    ['pix', 'paga com Pix'],
    ['boleto', 'paga com boleto'],
    ['card', 'paga com cartão'],
  ] as const)('says what a Bill was paid with: %s (#2058)', async (paidWith, text) => {
    pastPages = {
      '': {
        bills: [bill({ standing: 'paid', paidWith, canPay: false })],
        showsServiceInvoices: false,
      },
    };
    open();
    await userEvent
      .setup()
      .click(
        await within(await table()).findByRole('button', { name: /^Ver / }),
      );

    const viewed = await screen.findByTestId('past-bill-window');
    expect(viewed).toHaveTextContent(text);
    expect(
      within(viewed).queryByRole('button', { name: 'Pagar agora' }),
    ).toBeNull();
  });

  it('says there is none yet', async () => {
    open();

    const region = await screen.findByRole('region', {
      name: m.billing_past_title(),
    });
    expect(
      await within(region).findByText('Nenhuma fatura anterior.'),
    ).toBeVisible();
  });
});

describe('who to write to about a wrong Bill (#2058)', () => {
  afterEach(() => {
    supportEmail.value = null;
  });

  it('names the support address on the Bill, and nothing while none is set', async () => {
    supportEmail.value = 'ajuda@platform.test';
    const { unmount } = open();
    const region = await screen.findByTestId('current-bill');
    expect(
      await within(region).findByRole('link', { name: 'ajuda@platform.test' }),
    ).toHaveAttribute(
      'href',
      `mailto:ajuda@platform.test?subject=${encodeURIComponent('Fatura de Novembro 2026')}`,
    );
    unmount();

    supportEmail.value = null;
    open();
    await screen.findByText('Escala de voluntários');
    expect(screen.queryByText(/Algo errado nesta fatura/)).toBeNull();
  });
});

describe('the Dados de cobrança dialog', () => {
  it('says which fields it needs, and reaches Salvar, which says what is missing (#2058)', async () => {
    const user = userEvent.setup();
    profile = SAVED;
    open();
    await user.click(
      within(await panel()).getByRole('button', { name: 'Editar' }),
    );
    await waitForDialogFocus();
    const dialog = screen.getByRole('dialog', { name: 'Dados de cobrança' });
    const city = within(dialog).getByRole('textbox', { name: 'Cidade' });
    expect(city).toBeRequired();
    expect(
      within(dialog).getByRole('combobox', { name: 'Tipo de documento' }),
    ).toBeRequired();
    expect(
      within(dialog).getByRole('textbox', { name: 'Complemento' }),
    ).not.toBeRequired();

    await user.clear(city);
    const salvar = within(dialog).getByRole('button', { name: 'Salvar' });
    expect(salvar).toHaveAttribute('aria-disabled', 'true');
    expect(salvar).toHaveAccessibleDescription('Falta preencher: Cidade.');
    salvar.focus();
    expect(salvar).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(saves).toEqual([]);
  });

  it('says only who the details identify while nothing is saved', async () => {
    const user = userEvent.setup();
    open();
    await user.click(
      within(await panel()).getByRole('button', { name: 'Editar' }),
    );
    await waitForDialogFocus();
    expect(
      screen.getByRole('dialog', { name: 'Dados de cobrança' }),
    ).toHaveAccessibleDescription('Identificam quem paga as faturas.');
  });

  it('adds that a change applies from the next Bill once a profile is saved', async () => {
    const user = userEvent.setup();
    profile = SAVED;
    open();
    await user.click(
      within(await panel()).getByRole('button', { name: 'Editar' }),
    );
    await waitForDialogFocus();
    expect(
      screen.getByRole('dialog', { name: 'Dados de cobrança' }),
    ).toHaveAccessibleDescription(
      'Identificam quem paga as faturas. Uma mudança vale a partir da próxima fatura.',
    );
  });
});

describe('the CEP in Dados de cobrança (#2040)', () => {
  const FOUND = {
    cep: '13015904',
    street: 'Rua Barão de Jaguara',
    bairro: 'Centro',
    city: 'Campinas',
    uf: 'SP',
  };
  const openDialog = async () => {
    await userEvent.click(
      within(await panel()).getByRole('button', {
        name: /^(Editar|Adicionar dados de cobrança)$/,
      }),
    );
    await waitForDialogFocus();
    return screen.getByRole('dialog', { name: 'Dados de cobrança' });
  };
  const field = (dialog: HTMLElement, name: string) =>
    within(dialog).getByLabelText(name);
  const typeCep = async (dialog: HTMLElement, cep: string) => {
    await userEvent.clear(field(dialog, 'CEP'));
    await userEvent.type(field(dialog, 'CEP'), cep);
  };
  const cepStatus = (dialog: HTMLElement) =>
    within(dialog).getByTestId('billing-profile-cep-status');

  it('comes first and fills in street, neighbourhood, city and state, then goes on to the number', async () => {
    lookupCep.mockResolvedValue(FOUND);
    profile = { ...PREFILL, address: null };
    open();
    const dialog = await openDialog();
    expect(
      field(dialog, 'CEP').compareDocumentPosition(field(dialog, 'Rua')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(field(dialog, 'CEP')).toHaveAccessibleDescription(
      'Preenche rua, bairro, cidade e UF.',
    );

    await typeCep(dialog, '13015-904');

    await waitFor(() =>
      expect(field(dialog, 'Rua')).toHaveValue('Rua Barão de Jaguara'),
    );
    expect(field(dialog, 'Bairro')).toHaveValue('Centro');
    expect(field(dialog, 'Cidade')).toHaveValue('Campinas');
    expect(field(dialog, 'UF')).toHaveTextContent('SP');
    expect(field(dialog, 'Número')).toHaveFocus();
    expect(cepStatus(dialog)).toHaveAttribute('role', 'status');
    expect(cepStatus(dialog)).toHaveTextContent(m.billing_profile_cep_filled());
    // Asked once, with the CEP and nothing else.
    expect(lookupCep.mock.calls).toEqual([
      [{ cep: '13015904', signal: expect.any(AbortSignal) }],
    ]);
  });

  it('keeps what was typed by hand and replaces what an earlier CEP put there', async () => {
    lookupCep.mockResolvedValueOnce(FOUND).mockResolvedValueOnce({
      ...FOUND,
      cep: '13800000',
      street: '',
      bairro: '',
      city: 'Mogi Mirim',
    });
    profile = { ...PREFILL, address: null };
    open();
    const dialog = await openDialog();
    await userEvent.type(field(dialog, 'Bairro'), 'Cambuí');
    await typeCep(dialog, '13015904');
    await waitFor(() =>
      expect(field(dialog, 'Rua')).toHaveValue('Rua Barão de Jaguara'),
    );
    expect(field(dialog, 'Bairro')).toHaveValue('Cambuí');

    await typeCep(dialog, '13800000');

    await waitFor(() =>
      expect(field(dialog, 'Cidade')).toHaveValue('Mogi Mirim'),
    );
    expect(field(dialog, 'Rua')).toHaveValue('');
    expect(field(dialog, 'Rua')).toHaveFocus();
    expect(field(dialog, 'Bairro')).toHaveValue('Cambuí');
  });

  it('asks nothing when the saved CEP is typed again', async () => {
    profile = SAVED;
    open();
    const dialog = await openDialog();

    await typeCep(dialog, '13020-000');

    expect(lookupCep).not.toHaveBeenCalled();
    expect(field(dialog, 'Rua')).toHaveValue('Avenida Brasil');
  });

  it('doesn’t save a new CEP beside the old street while it is looked up', async () => {
    let answer: (found: typeof FOUND) => void = () => undefined;
    lookupCep.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    profile = SAVED;
    open();
    const dialog = await openDialog();
    const save = within(dialog).getByRole('button', { name: 'Salvar' });
    await typeCep(dialog, '13015904');

    expect(cepStatus(dialog)).toHaveTextContent('Buscando…');
    expect(save).toHaveAttribute('aria-disabled', 'true');
    // The person has moved on: the answer doesn't take the focus.
    await userEvent.click(field(dialog, 'Complemento'));
    await act(async () => answer(FOUND));

    await waitFor(() =>
      expect(save).not.toHaveAttribute('aria-disabled', 'true'),
    );
    expect(field(dialog, 'Rua')).toHaveValue('Rua Barão de Jaguara');
    expect(field(dialog, 'Complemento')).toHaveFocus();
  });

  it.each([
    ['isn’t found', () => lookupCep.mockResolvedValue(null), 'not_found'],
    [
      'can’t be looked up',
      () => lookupCep.mockRejectedValue(new CepLookupFailed()),
      'failed',
    ],
  ] as const)('says so when the CEP %s, and the address can be typed', async (_, answer, text) => {
    answer();
    profile = SAVED;
    open();
    const dialog = await openDialog();
    await typeCep(dialog, '13015904');

    await waitFor(() =>
      expect(cepStatus(dialog)).toHaveTextContent(
        m[`church_settings_address_cep_${text}`](),
      ),
    );
    expect(field(dialog, 'Rua')).toHaveValue('Avenida Brasil');
    await userEvent.clear(field(dialog, 'Rua'));
    await userEvent.type(field(dialog, 'Rua'), 'Rua Nova');
    expect(
      within(dialog).getByRole('button', { name: 'Salvar' }),
    ).not.toHaveAttribute('aria-disabled', 'true');
  });
});

describe('under a Courtesy, and after a Waiver (spec #1554, section 8)', () => {
  const chip = () => screen.queryByTestId('billing-courtesy-chip');
  const nextBill = () =>
    screen.findByRole('region', { name: m.next_bill_title() });
  const underCourtesy = ({
    until,
    endingNoticeSent = false,
  }: Pick<NonNullable<GetBilling200['courtesy']>, 'until'> &
    Partial<NonNullable<GetBilling200['courtesy']>>) => {
    billing = { ...billing, courtesy: { until, endingNoticeSent } };
    mswServer.use(
      http.post(`${API}/church-settings/modules/next-bill`, () =>
        HttpResponse.json({ ...BILL, noBillReason: 'courtesy' }),
      ),
    );
  };

  it('shows nothing new to a Church with neither', async () => {
    pastPages = {
      '': {
        bills: [bill({ month: '2026-10-01' })],
        showsServiceInvoices: false,
      },
    };
    open();

    await screen.findByRole('grid', { name: m.billing_past_title() });
    await within(await nextBill()).findByText('Total');
    expect(chip()).toBeNull();
    expect(screen.queryByText(/[Cc]ortesia|Dispensada/)).toBeNull();
  });

  it('shows the chip and "Sem fatura" before the ending notice, with no alert', async () => {
    underCourtesy({ until: '2027-06-30' });
    open();

    expect(
      await screen.findByTestId('billing-courtesy-chip'),
    ).toHaveTextContent('Cortesia até30/06/2027');
    const region = await nextBill();
    expect(
      await within(region).findByText('Sem fatura durante a cortesia.'),
    ).toBeVisible();
    expect(region).not.toHaveTextContent('Total');
    expect(region).not.toHaveTextContent('Nada a pagar');
    expect(region).not.toHaveTextContent('Sai em');
    expect(screen.queryByRole('status', { name: /cortesia/ })).toBeNull();
  });

  // The Church is in São Paulo: one browser west of it, one east.
  it.each([
    'Pacific/Honolulu',
    'Pacific/Auckland',
  ])('alerts after the ending notice with the same days from a browser in %s', async (browserZone) => {
    vi.stubEnv('TZ', browserZone);
    try {
      underCourtesy({ until: '2027-06-30', endingNoticeSent: true });
      open();

      const alert = await screen.findByRole('status', {
        name: 'A cortesia termina em 30/06/2027.',
      });
      expect(alert).toHaveTextContent('As faturas voltam em 01/07/2027.');
      expect(screen.getByTestId('billing-courtesy-chip')).toHaveTextContent(
        '30/06/2027',
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('with billing off, never says the Bills come back (#1912)', async () => {
    underCourtesy({ until: '2027-06-30', endingNoticeSent: true });
    billing = { ...billing, isBillingOff: true };
    open();

    expect(await screen.findByTestId('billing-courtesy-chip')).toBeVisible();
    expect(screen.queryByRole('status', { name: /cortesia/ })).toBeNull();
  });

  it('has a chip with no day and no alert while open-ended', async () => {
    underCourtesy({ until: null });
    open();

    expect(
      await screen.findByTestId('billing-courtesy-chip'),
    ).toHaveTextContent(/^Cortesia$/);
    expect(screen.queryByRole('status', { name: /cortesia/ })).toBeNull();
  });

  it('says all of it in English', async () => {
    overwriteGetLocale(() => 'en');
    underCourtesy({ until: '2027-06-30', endingNoticeSent: true });
    billing = {
      ...billing,
      currentBill: bill({
        standing: 'nothing-to-pay',
        forgivenReason: 'waived',
        canPay: false,
      }),
    };
    open();

    expect(
      await screen.findByTestId('billing-courtesy-chip'),
    ).toHaveTextContent('Courtesy until30/06/2027');
    expect(
      await screen.findByRole('status', {
        name: 'The courtesy ends on 30/06/2027.',
      }),
    ).toHaveTextContent('Bills come back on 01/07/2027.');
    expect(
      await screen.findByText('No bill during the courtesy.'),
    ).toBeVisible();
    expect(screen.getByTestId('bill-standing')).toHaveTextContent('Waived');
  });

  it('reads Dispensada on a waived Bill among the past ones, with its amount and only its eye', async () => {
    pastPages = {
      '': {
        showsServiceInvoices: false,
        bills: [
          bill({
            month: '2026-03-01',
            standing: 'nothing-to-pay',
            forgivenReason: 'waived',
            canPay: false,
          }),
        ],
      },
    };
    open();

    const grid = await screen.findByRole('grid', {
      name: m.billing_past_title(),
    });
    const [, row] = within(grid).getAllByRole('row');
    expect(row).toHaveTextContent(
      'Março 2026Escala de voluntáriosR$ 99,00Dispensada',
    );
    expect(within(row as HTMLElement).getAllByRole('button')).toEqual([
      within(row as HTMLElement).getByRole('button', { name: /^Ver / }),
    ]);
  });
});

describe('Service Invoices (spec #1553, section 9)', () => {
  type Invoice = NonNullable<Bill['serviceInvoice']>;
  const READY: Invoice = { state: 'ready', canDownload: true };
  const NO_DOWNLOAD: Invoice = { state: 'ready', canDownload: false };
  const ISSUING: Invoice = { state: 'issuing', canDownload: false };
  const LATE: Invoice = { state: 'late', canDownload: false };
  const CANCELLED: Invoice = { state: 'cancelled', canDownload: false };
  const PDF = 'https://fake-invoices.invalid/1957.pdf';
  const CURRENT = bill().id;
  const OCTOBER = 'b0000000-0000-4000-8000-000000000010';
  /** Each download asked for, by Bill id. */
  let downloads: string[];
  /** What the next downloads answer: the link, a refusal or no network. */
  let downloadAnswer: 'link' | 'refused' | 'broken' | 'offline';

  const past = (invoices: (Invoice | null)[]): ListBills200 => ({
    showsServiceInvoices: true,
    bills: invoices.map((serviceInvoice, at) =>
      bill({
        id: at === 0 ? OCTOBER : `b0000000-0000-4000-8000-00000000002${at}`,
        month: `2026-${String(10 - at).padStart(2, '0')}-01`,
        standing: 'paid',
        canPay: false,
        serviceInvoice,
      }),
    ),
  });
  const showCurrent = (serviceInvoice: Invoice | null) => {
    billing = {
      ...billing,
      showsServiceInvoices: true,
      currentBill: bill({ standing: 'paid', canPay: false, serviceInvoice }),
    };
  };
  // By test id: the loading panel wears the same heading.
  const current = () => screen.findByTestId('current-bill');
  const table = () =>
    screen.findByRole('grid', { name: m.billing_past_title() });
  const cards = () => screen.findByTestId('data-table-mobile-list');
  const headers = (grid: HTMLElement) =>
    within(grid)
      .getAllByRole('columnheader')
      .map((header) => header.textContent);
  const downloadName = 'Baixar nota fiscal de Novembro 2026';
  const askCurrent = async (user: ReturnType<typeof userEvent.setup>) =>
    user.click(
      await within(await current()).findByRole('button', {
        name: downloadName,
      }),
    );

  beforeEach(() => {
    downloads = [];
    downloadAnswer = 'link';
    mswServer.use(
      http.get(`${API}/billing/bills/:billId/service-invoice`, ({ params }) => {
        downloads.push(String(params.billId));
        if (downloadAnswer === 'offline') return HttpResponse.error();
        if (downloadAnswer === 'broken') {
          return HttpResponse.json(
            { error: 'INTERNAL_SERVER_ERROR', message: 'do servidor' },
            { status: 500 },
          );
        }
        if (downloadAnswer === 'refused') {
          return HttpResponse.json(
            {
              error: 'SERVICE_INVOICE_NOT_AVAILABLE',
              message: m.error_service_invoice_not_available(),
            },
            { status: 409 },
          );
        }
        return HttpResponse.json({ billId: params.billId, pdfUrl: PDF });
      }),
    );
  });

  afterEach(() => {
    onlineManager.setOnline(true);
    overwriteGetLocale(() => 'pt-BR');
  });

  it.each([
    ['issuing', ISSUING, 'Nota fiscal sendo emitida'],
    ['late', LATE, 'Nota fiscal atrasada. Estamos resolvendo.'],
    ['cancelled', CANCELLED, 'Nota fiscal cancelada'],
    ['ready with no download', NO_DOWNLOAD, 'Nota fiscal emitida'],
  ])('says %s on Fatura atual in plain text, with no control', async (_, invoice, words) => {
    showCurrent(invoice);
    open();

    const region = await current();

    expect(await within(region).findByText(words)).toBeVisible();
    expect(
      within(region).queryByRole('button', { name: /nota fiscal/i }),
    ).toBeNull();
    expect(
      within(region).queryByRole('link', { name: /nota fiscal/i }),
    ).toBeNull();
  });

  it('gives the comprovante of a paid Fatura atual, asked on the click', async () => {
    const receiptUrl = 'https://sandbox.asaas.com/comprovantes/1790';
    const asked: string[] = [];
    mswServer.use(
      http.get(`${API}/billing/bills/:billId/receipt`, ({ params }) => {
        asked.push(String(params.billId));
        return asked.length === 1
          ? HttpResponse.json(
              {
                error: 'BILL_RECEIPT_NOT_AVAILABLE',
                message: m.error_bill_receipt_not_available(),
              },
              { status: 409 },
            )
          : HttpResponse.json({ billId: params.billId, receiptUrl });
      }),
    );
    const paid = bill({
      standing: 'paid',
      canPay: false,
      canOpenReceipt: true,
    });
    billing = { ...billing, currentBill: paid };
    const user = userEvent.setup();
    open();

    const region = await current();
    const button = await within(region).findByRole('button', {
      name: 'Baixar comprovante de Novembro 2026',
    });
    expect(asked).toEqual([]);
    await user.click(button);
    expect(await within(region).findByRole('alert')).toHaveTextContent(
      m.error_bill_receipt_not_available(),
    );
    await user.click(button);

    expect(
      await within(region).findByRole('link', {
        name: 'Abrir comprovante de Novembro 2026',
      }),
    ).toHaveAttribute('href', receiptUrl);
    expect(asked).toEqual([paid.id, paid.id]);
  });

  it('says nothing on a Fatura atual with no invoice', async () => {
    showCurrent(null);
    open();

    const region = await current();
    await within(region).findByText('Paga');

    expect(region).not.toHaveTextContent(/nota fiscal/i);
  });

  it('has a Nota fiscal column, each state in a word, before the actions', async () => {
    pastPages = {
      '': past([ISSUING, READY, LATE, CANCELLED, NO_DOWNLOAD, null]),
    };
    open();

    const grid = await table();

    expect(headers(grid)).toEqual([
      'Mês',
      'Módulos',
      'Valor',
      'Situação',
      'Nota fiscal',
      'Ações',
    ]);
    const cells = within(grid)
      .getAllByRole('row')
      .slice(1)
      .map((row) => within(row).getAllByRole('gridcell')[3]?.textContent);
    expect(cells).toEqual([
      'Em emissão',
      'Baixar',
      'Aguardando emissão',
      'Cancelada',
      'Emitida',
      '–Sem nota fiscal',
    ]);
    expect(
      within(grid).getByRole('button', {
        name: 'Baixar nota fiscal de Setembro 2026',
      }),
    ).toBeVisible();
  });

  it('shows the state and the download on the phone card, and nothing for a Bill with none', async () => {
    pastPages = { '': past([READY, LATE, null]) };
    open();
    await table();

    const [ready, late, none] = within(await cards()).getAllByRole('listitem');

    expect(
      within(ready as HTMLElement).getByRole('button', {
        name: 'Baixar nota fiscal de Outubro 2026',
      }),
    ).toHaveTextContent('Baixar nota fiscal');
    expect(late).toHaveTextContent('Nota fiscal atrasada. Estamos resolvendo.');
    expect(none).not.toHaveTextContent(/nota fiscal/i);
  });

  it('shows no column and no text while the server says not to', async () => {
    pastPages = { '': { ...past([null]), showsServiceInvoices: false } };
    open();

    const grid = await table();
    await current();

    expect(headers(grid)).toEqual([
      'Mês',
      'Módulos',
      'Valor',
      'Situação',
      'Ações',
    ]);
    expect(screen.queryByText(/nota fiscal/i)).toBeNull();
  });

  it('asks for the link only on the click, and offers it in a new tab that learns nothing of this one', async () => {
    const user = userEvent.setup();
    showCurrent(READY);
    open();
    const region = await current();
    await within(region).findByRole('button', { name: downloadName });
    expect(downloads).toEqual([]);

    await askCurrent(user);

    const link = await within(region).findByRole('link', {
      name: 'Abrir nota fiscal de Novembro 2026',
    });
    expect(downloads).toEqual([CURRENT]);
    expect(link).toHaveAttribute('href', PDF);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    // The keyboard and a screen reader are left on it, not on the page's start.
    expect(link).toHaveFocus();
    const kept = queryClient
      .getQueryCache()
      .getAll()
      .map((query) => query.state.data);
    expect(JSON.stringify(kept)).not.toContain(PDF);
  });

  it('downloads a past Bill’s from its row, and keeps Dispensada on a waived one', async () => {
    const user = userEvent.setup();
    pastPages = { '': past([READY]) };
    Object.assign(pastPages['']?.bills[0] as Bill, {
      standing: 'nothing-to-pay',
      forgivenReason: 'waived',
    });
    open();
    const grid = await table();
    expect(grid).toHaveTextContent('Dispensada');

    await user.click(
      within(grid).getByRole('button', {
        name: 'Baixar nota fiscal de Outubro 2026',
      }),
    );

    expect(
      await within(grid).findByRole('link', {
        name: 'Abrir nota fiscal de Outubro 2026',
      }),
    ).toHaveAttribute('href', PDF);
    expect(downloads).toEqual([OCTOBER]);
  });

  it.each([
    'broken' as const,
    'offline' as const,
  ])('says so beside the button on a %s download, and tries again', async (answer) => {
    const user = userEvent.setup();
    showCurrent(READY);
    downloadAnswer = answer;
    open();
    const region = await current();
    await within(region).findByRole('button', { name: downloadName });
    if (answer === 'offline') onlineManager.setOnline(false);

    await askCurrent(user);

    expect(await within(region).findByRole('alert')).toHaveTextContent(
      'Não foi possível baixar a nota fiscal. Tente de novo.',
    );
    downloadAnswer = 'link';
    await askCurrent(user);
    await within(region).findByRole('link', { name: /Abrir nota fiscal/ });
    expect(within(region).queryByRole('alert')).toBeNull();
    expect(downloads).toEqual([CURRENT, CURRENT]);
  });

  it('says why a download is refused and reads the Bills again', async () => {
    const user = userEvent.setup();
    showCurrent(READY);
    pastPages = { '': past([READY]) };
    downloadAnswer = 'refused';
    open();
    const region = await current();
    await within(region).findByRole('button', { name: downloadName });
    await table();
    const before = { billingReads, pastReads };
    billing = {
      ...billing,
      currentBill: bill({
        standing: 'paid',
        canPay: false,
        serviceInvoice: CANCELLED,
      }),
    };

    await askCurrent(user);

    expect(await within(region).findByRole('alert')).toHaveTextContent(
      'A nota fiscal desta fatura não pode ser baixada agora.',
    );
    expect(
      await within(region).findByText('Nota fiscal cancelada'),
    ).toBeVisible();
    await waitFor(() => {
      expect(billingReads).toBe(before.billingReads + 1);
      expect(pastReads).toBe(before.pastReads + 1);
    });
  });

  it('says it in English, keeping "nota fiscal"', async () => {
    overwriteGetLocale(() => 'en');
    showCurrent(READY);
    pastPages = { '': past([ISSUING]) };
    open();

    expect(
      await screen.findByRole('button', {
        name: 'Download nota fiscal for November 2026',
      }),
    ).toHaveTextContent('Download nota fiscal');
    const grid = await screen.findByRole('grid', {
      name: m.billing_past_title(),
    });
    expect(headers(grid)).toContain('Nota fiscal');
    expect(grid).toHaveTextContent('Being issued');
  });
});

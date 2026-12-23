import { m } from '@church/i18n/messages';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  GetBillingProfile200,
  PreviewNextBill200,
  RevokeAccessRoleBody,
  SaveBillingProfileBody,
} from '@/infrastructure/api/churchAPI.schemas';
import { resolvedActiveChurchStatus } from '@/tests/setup/active-church';
import {
  CALLER_MEMBER_ID,
  callerCapabilitiesFixture,
} from '@/tests/setup/caller-capabilities';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { waitForDialogFocus } from '@/tests/setup/dialog';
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
vi.mock('@/components/app-shell', () => ({
  AppShell: ({ children }: ChildrenProps) => children,
}));
vi.mock('@/components/theme-provider', () => ({
  ThemeProvider: ({ children }: ChildrenProps) => children,
}));
vi.mock('@/components/ui/sonner', async () => ({
  Toaster: (await import('sonner')).Toaster,
}));

const API = 'http://localhost:3000/api/v1';
const PROFILE = `${API}/billing/profile`;

/** What Core knows: the Legal Profile and the Main Address, not saved. */
const PREFILL: GetBillingProfile200 = {
  saved: false,
  paidModuleOn: true,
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
  totalCentavos: 0,
};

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

beforeEach(() => {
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
  queryClient.clear();
});

const open = () => renderRoute({ initialPath: '/app/billing', queryClient });
const panel = () =>
  screen.findByRole('region', { name: m.billing_profile_title() });
const ALERT = 'Adicione os dados de cobrança';

describe('who opens Faturamento', () => {
  it.each([
    ['an Admin', { isChurchAdmin: true }],
    ['a Church Member', {}],
  ])('tells %s they have no access, and asks for nothing', async (_, who) => {
    caller = who;
    open();

    expect(await screen.findByText(m.shell_no_access())).toBeVisible();
    expect(profileReads).toBe(0);
  });

  it("shows who sees the bills today's count and Member Range, information only", async () => {
    open();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Faturamento' }),
    ).toHaveFocus();
    expect(await screen.findByTestId('billing-range-chip')).toHaveTextContent(
      'Faixa151 a 500 membros',
    );
    expect(screen.getByTestId('billing-count-chip')).toHaveTextContent(
      'Maior número de membros neste mês212',
    );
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
    expect(screen.getByRole('status', { name: ALERT })).toHaveTextContent(
      m.billing_profile_alert_description(),
    );
  });

  it('asks for nothing while no paid Module is on', async () => {
    profile = { ...PREFILL, paidModuleOn: false };
    open();

    expect(within(await panel()).getByText('Ainda não salvos')).toBeVisible();
    expect(screen.queryByRole('status', { name: ALERT })).toBeNull();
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
    expect(document).toHaveValue('11222333000181');
    expect(within(dialog).getByLabelText('CEP')).toHaveValue('13020000');

    const save = within(dialog).getByRole('button', { name: 'Salvar' });
    // No billing email yet: nothing to save.
    expect(save).toBeDisabled();
    await user.type(
      within(dialog).getByLabelText('E-mail de cobrança'),
      'tesouraria@semente.test',
    );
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

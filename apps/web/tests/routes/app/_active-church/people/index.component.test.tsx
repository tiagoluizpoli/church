import { m } from '@church/i18n/messages';
import { overwriteGetLocale } from '@church/i18n/runtime';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type AxiosResponse } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { accessRoleName } from '@/features/core/people/components/access-roles';
import { XL_MEDIA_QUERY } from '@/hooks/use-media-query';
import type {
  ListPeople200,
  ListPeople200ItemsItem,
} from '@/infrastructure/api/churchAPI.schemas';
import { callerCapabilitiesFixture } from '@/tests/setup/caller-capabilities';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { renderRoute } from '@/tests/setup/render-route';

const getCallerCapabilities = vi.fn();
const listPeople = vi.fn();
const listInvitations = vi.fn();

vi.mock('@/utils/api-instances', async () => ({
  peopleApi: { listPeople: (...args: unknown[]) => listPeople(...args) },
  invitationsApi: {
    listInvitations: (...args: unknown[]) => listInvitations(...args),
  },
  callerCapabilitiesApi: {
    getCallerCapabilities: (...args: unknown[]) =>
      getCallerCapabilities(...args),
  },
  activeChurchApi: (await import('@/tests/setup/active-church'))
    .activeChurchApiMock,
}));

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    getSession: vi
      .fn()
      .mockResolvedValue({ data: { user: { id: 'u1' }, session: {} } }),
  },
}));

vi.mock('@/components/app-shell', () => ({
  AppShell: ({ children }: ChildrenProps) => children,
}));

vi.mock('@/components/theme-provider', () => ({
  ThemeProvider: ({ children }: ChildrenProps) => children,
}));

vi.mock('@/components/ui/sonner', () => ({ Toaster: () => null }));

function person(
  overrides: Partial<ListPeople200ItemsItem>,
): ListPeople200ItemsItem {
  return {
    id: 'mem-1',
    name: 'Ana Souza',
    email: 'ana@example.com',
    isAdmin: false,
    isOwner: false,
    isFinance: false,
    ministries: [],
    ...overrides,
  };
}

const KIDS_ID = '6f1c2a4e-8b3d-4c5e-9a7f-1b2c3d4e5f60';

const OPTIONS = {
  ministries: [
    { id: KIDS_ID, name: 'Kids' },
    { id: 'm-worship', name: 'Worship' },
  ],
};

const COUNTS = {
  total: 0,
  admins: 0,
  finance: 0,
  leaders: 0,
  volunteers: 0,
  withoutMinistry: 0,
};

function page(
  items: ListPeople200ItemsItem[],
  { counts = COUNTS, ...extra }: Partial<ListPeople200> = {},
): ListPeople200 {
  return { items, counts, options: OPTIONS, ...extra };
}

function renderPeople(initialPath = '/app/people') {
  return renderRoute({ initialPath, churchTimezone: 'UTC' });
}

async function rows() {
  const list = await screen.findByRole('list', { name: m.people_list_label() });
  return within(list).getAllByRole('listitem');
}

beforeEach(() => {
  vi.clearAllMocks();
  getCallerCapabilities.mockResolvedValue(
    callerCapabilitiesFixture({ isChurchAdmin: true }),
  );
  listInvitations.mockResolvedValue({
    items: [],
    options: { ministries: [], invitedAs: [] },
    counts: { pending: 4, expired: 6, closed: 0 },
  });
});

afterEach(() => {
  overwriteGetLocale(() => 'pt-BR');
  vi.restoreAllMocks();
});

/** jsdom's `matchMedia` matches everything; this one answers no to the 1280px query. */
function narrowDesktop() {
  const matchMedia = window.matchMedia.bind(window);
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    ...matchMedia(query),
    matches: query !== XL_MEDIA_QUERY,
  }));
}

/** jsdom has no layout: every `data-cut` text reports two lines where one fits. */
function cutEveryText() {
  vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(
    function (this: Element) {
      return this.hasAttribute('data-cut') ? 40 : 0;
    },
  );
}

const LONG_ROW: Partial<ListPeople200ItemsItem> = {
  isAdmin: true,
  isFinance: true,
  ministries: [
    { id: KIDS_ID, name: 'Kids', ministryAccessLevel: 'leader' },
    { id: 'm-worship', name: 'Worship', ministryAccessLevel: 'volunteer' },
  ],
};

async function desktopRow() {
  const table = await screen.findByRole('grid', {
    name: m.people_list_label(),
  });
  return within(table).getAllByRole('row')[1] as HTMLElement;
}

function cutTriggers(row: HTMLElement) {
  return [
    ...row.querySelectorAll<HTMLElement>(
      '[data-slot="tooltip-trigger"][tabindex="0"]',
    ),
  ].filter((trigger) => trigger.querySelector('[data-cut]'));
}

describe('People directory', () => {
  it.each([
    { width: 'from 1280px', narrow: false },
    { width: 'below 1280px', narrow: true },
  ])('shows the E-mail column only $width it has room', async ({ narrow }) => {
    if (narrow) narrowDesktop();
    listPeople.mockResolvedValue(page([person({})]));

    renderPeople();

    const row = await desktopRow();
    expect(
      screen.queryAllByRole('columnheader', {
        name: m.people_column_email(),
      }),
    ).toHaveLength(narrow ? 0 : 1);
    expect(within(row).queryAllByText('ana@example.com')).toHaveLength(
      narrow ? 0 : 1,
    );
    // The phone card keeps the e-mail at every width.
    expect((await rows())[0]).toHaveTextContent('ana@example.com');
  });

  it('makes nothing focusable while no text is cut', async () => {
    listPeople.mockResolvedValue(page([person(LONG_ROW)]));

    renderPeople();

    expect(cutTriggers(await desktopRow())).toHaveLength(0);
  });

  it('reads each cut text whole in a tooltip on keyboard focus, the Ministries in one', async () => {
    cutEveryText();
    listPeople.mockResolvedValue(page([person(LONG_ROW)]));
    const user = userEvent.setup();

    renderPeople();

    const row = await desktopRow();
    const [name, email, ministries] = cutTriggers(row);
    expect(cutTriggers(row)).toHaveLength(3);
    // The access badges are never cut.
    for (const badge of [
      m.join_church_access_admin(),
      accessRoleName('finance'),
    ]) {
      expect(within(row).getByText(badge)).not.toHaveAttribute('data-cut');
    }
    const whole = [
      [name, ['Ana Souza']],
      [email, ['ana@example.com']],
      [ministries, [`Kids · ${m.ministry_access_level_leader()}`, 'Worship']],
    ] as const;
    for (const [trigger, texts] of whole) {
      await user.tab();
      while (document.activeElement !== trigger) await user.tab();
      await waitFor(() => {
        const tooltip = document.querySelector('[data-slot="tooltip-content"]');
        for (const text of texts) expect(tooltip).toHaveTextContent(text);
      });
    }
  });

  it('shows a skeleton on first load, then keeps the data during a refetch', async () => {
    let release: (value: unknown) => void = () => undefined;
    listPeople.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const { queryClient } = renderPeople();

    const busy = await screen.findByRole('status', {
      name: m.people_loading(),
    });
    expect(busy).toHaveAttribute('aria-busy', 'true');
    await waitFor(() => {
      expect(busy.querySelector('[data-slot="skeleton"]')).not.toBeNull();
    });

    listPeople.mockReturnValue(new Promise(() => undefined));
    release(page([person({})]));
    expect(await rows()).toHaveLength(1);
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();

    void queryClient.invalidateQueries();
    await waitFor(() => expect(listPeople).toHaveBeenCalledTimes(2));
    expect(await rows()).toHaveLength(1);
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it('lists members with Ministries, leader and Admin badges, including those in no Ministry', async () => {
    listPeople.mockResolvedValue(
      page([
        person({
          isAdmin: true,
          ministries: [
            { id: KIDS_ID, name: 'Kids', ministryAccessLevel: 'leader' },
            {
              id: 'm-worship',
              name: 'Worship',
              ministryAccessLevel: 'volunteer',
            },
          ],
        }),
        person({ id: 'mem-2', name: 'Bia Lima', email: 'bia@example.com' }),
      ]),
    );

    renderPeople();

    const [first, second] = await rows();
    expect(first).toHaveTextContent('Ana Souza');
    const view = within(first).getByRole('link', { name: 'Ver Ana Souza' });
    expect(view).toHaveAttribute('href', '/app/people/mem-1');
    // The eye icon button replaces the "Ver" text button, on the phone card and the desktop row.
    expect(view).toHaveTextContent('');
    expect(view.closest('[data-slot="row-actions"]')).not.toBeNull();
    const desktopView = screen
      .getAllByRole('link', { name: 'Ver Ana Souza' })
      .find((link) => link.closest('[role="row"]')) as HTMLElement;
    expect(desktopView).toHaveTextContent('');
    expect(desktopView.closest('[data-slot="row-actions"]')).not.toBeNull();
    expect(
      within(first).queryByRole('link', { name: 'Ana Souza' }),
    ).not.toBeInTheDocument();
    expect(first).toHaveTextContent('ana@example.com');
    expect(first).toHaveTextContent(m.join_church_access_admin());
    expect(first).toHaveTextContent('Kids · Líder do ministério');
    expect(first).toHaveTextContent('Worship');
    expect(first).not.toHaveTextContent('Worship · Voluntário');
    expect(second).toHaveTextContent(m.people_no_ministries());
    expect(second).not.toHaveTextContent(m.join_church_access_admin());
    expect(listPeople).toHaveBeenCalledWith({});
  });

  it('shows the server scope counts in the header, not the loaded row count', async () => {
    listPeople.mockResolvedValue(
      page([person({})], {
        counts: {
          total: 143,
          admins: 2,
          finance: 3,
          leaders: 9,
          volunteers: 120,
          withoutMinistry: 14,
        },
      }),
    );

    renderPeople();

    await rows();
    expect(screen.getByTestId('people-total-chip')).toHaveTextContent('143');
    expect(screen.getByTestId('people-admins-chip')).toHaveTextContent('2');
    expect(screen.getByTestId('people-finance-chip')).toHaveTextContent(
      `${m.people_stat_finance()}3`,
    );
    expect(screen.getByTestId('people-leaders-chip')).toHaveTextContent('9');
    expect(screen.getByTestId('people-volunteers-chip')).toHaveTextContent(
      '120',
    );
    expect(screen.getByTestId('people-no-ministry-chip')).toHaveTextContent(
      '14',
    );
  });

  it('hides every number that is 0, and always shows the total', async () => {
    listPeople.mockResolvedValue(
      page([person({})], { counts: { ...COUNTS, leaders: 1 } }),
    );

    renderPeople();

    await rows();
    expect(screen.getByTestId('people-total-chip')).toHaveTextContent('0');
    expect(screen.getByTestId('people-leaders-chip')).toHaveTextContent('1');
    for (const chip of ['admins', 'finance', 'volunteers', 'no-ministry']) {
      expect(screen.queryByTestId(`people-${chip}-chip`)).toBeNull();
    }
  });

  it('gives a Volunteer no-access without reading people', async () => {
    getCallerCapabilities.mockResolvedValue(callerCapabilitiesFixture({}));

    renderPeople();

    expect(await screen.findByText(m.shell_no_access())).toBeInTheDocument();
    expect(listPeople).not.toHaveBeenCalled();
  });

  it('loads more pages by cursor and restarts at the first page when a filter changes', async () => {
    const user = userEvent.setup();
    listPeople
      .mockResolvedValueOnce(page([person({})], { nextCursor: 'c1' }))
      .mockResolvedValueOnce(page([person({ id: 'mem-2', name: 'Bia Lima' })]))
      .mockResolvedValue(page([person({ id: 'mem-3', name: 'Caio' })]));

    renderPeople();
    await rows();
    await user.click(
      screen.getByRole('button', { name: m.invitations_load_more() }),
    );
    await waitFor(async () => expect(await rows()).toHaveLength(2));
    expect(listPeople).toHaveBeenLastCalledWith({ cursor: 'c1' });

    await user.type(
      screen.getByLabelText(m.people_filter_search()),
      '  caio  ',
    );
    await waitFor(() =>
      expect(listPeople).toHaveBeenLastCalledWith({ search: 'caio' }),
    );
    expect(screen.getByLabelText(m.people_filter_search())).toHaveValue(
      '  caio  ',
    );
    await waitFor(async () => expect(await rows()).toHaveLength(1));
  });

  it('sends the Access filter and offers only the scoped Ministries', async () => {
    const user = userEvent.setup();
    listPeople.mockResolvedValue(page([person({})]));

    renderPeople();
    await rows();
    await user.click(screen.getByLabelText(m.people_filter_access()));
    await user.click(
      await screen.findByRole('option', {
        name: 'Líder do ministério',
      }),
    );

    await waitFor(() =>
      expect(listPeople).toHaveBeenLastCalledWith({ access: 'leader' }),
    );
    await user.click(screen.getByLabelText(m.people_filter_ministry()));
    expect(await screen.findByRole('option', { name: 'Kids' })).toBeVisible();
  });

  it('explains an empty Church and a filter with no matches', async () => {
    const user = userEvent.setup();
    listPeople.mockResolvedValueOnce(page([]));
    renderPeople();
    expect(await screen.findByText(m.people_empty())).toBeInTheDocument();

    listPeople.mockResolvedValue(page([]));
    await user.type(screen.getByLabelText(m.people_filter_search()), 'zzz');
    expect(
      await screen.findByText(m.people_empty_filtered()),
    ).toBeInTheDocument();
    listPeople.mockResolvedValue(page([person({})]));
    await user.click(
      screen.getByRole('button', { name: m.invitations_clear_filters() }),
    );
    expect(await rows()).toHaveLength(1);
    expect(screen.getByLabelText(m.people_filter_search())).toHaveValue('');
  });

  it('searches live without a submit button and keeps the filters in the URL', async () => {
    const user = userEvent.setup();
    listPeople.mockResolvedValue(page([person({})]));

    const { router } = renderPeople();
    await rows();
    expect(
      screen.queryByRole('button', { name: m.invitations_filter_search() }),
    ).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(m.people_filter_search()), 'ana');
    await waitFor(() =>
      expect(router.state.location.search).toEqual({ search: 'ana' }),
    );
    await user.click(screen.getByLabelText(m.people_filter_access()));
    await user.click(
      await screen.findByRole('option', {
        name: 'Líder do ministério',
      }),
    );
    await waitFor(() =>
      expect(router.state.location.search).toEqual({
        search: 'ana',
        access: 'leader',
      }),
    );
  });

  it('restores the filters from the URL and drops malformed ones', async () => {
    listPeople.mockResolvedValue(page([person({})]));

    renderPeople(
      `/app/people?search=ana&ministryId=${KIDS_ID}&access=treasurer`,
    );

    await rows();
    expect(listPeople).toHaveBeenCalledWith({
      search: 'ana',
      ministryId: KIDS_ID,
    });
    expect(screen.getByLabelText(m.people_filter_search())).toHaveValue('ana');
    expect(screen.getByLabelText(m.people_filter_ministry())).toHaveTextContent(
      'Kids',
    );
  });

  it('round-trips the one Ministry select in its three forms through the URL', async () => {
    const user = userEvent.setup();
    listPeople.mockResolvedValue(page([person({})]));

    const { router } = renderPeople('/app/people?ministryId=none');

    await rows();
    expect(listPeople).toHaveBeenCalledWith({ ministryId: 'none' });
    const filters = screen.getByRole('form', {
      name: m.people_filters_label(),
    });
    expect(
      within(filters)
        .getAllByRole('combobox')
        .map((select) => select.id),
    ).toEqual(['people-filter-ministry', 'people-filter-access']);
    const ministry = () => screen.getByLabelText(m.people_filter_ministry());
    expect(ministry()).toHaveTextContent('Sem ministério');

    await user.click(ministry());
    expect(
      (await screen.findAllByRole('option')).map((o) => o.textContent),
    ).toEqual(['Todos os ministérios', 'Sem ministério', 'Kids', 'Worship']);
    await user.click(screen.getByRole('option', { name: 'Kids' }));
    await waitFor(() =>
      expect(listPeople).toHaveBeenLastCalledWith({ ministryId: KIDS_ID }),
    );
    expect(router.state.location.search).toEqual({ ministryId: KIDS_ID });
    expect(ministry()).toHaveTextContent('Kids');

    await user.click(ministry());
    await user.click(
      await screen.findByRole('option', { name: 'Todos os ministérios' }),
    );
    await waitFor(() => expect(listPeople).toHaveBeenLastCalledWith({}));
    expect(router.state.location.search).toEqual({});
    expect(ministry()).toHaveTextContent('Todos os ministérios');

    await user.click(ministry());
    await user.click(
      await screen.findByRole('option', { name: 'Sem ministério' }),
    );
    await waitFor(() =>
      expect(listPeople).toHaveBeenLastCalledWith({ ministryId: 'none' }),
    );
    expect(router.state.location.search).toEqual({ ministryId: 'none' });
  });

  it('searches the Ministry filter among the loaded Ministries, the two broad choices set apart', async () => {
    const user = userEvent.setup();
    listPeople.mockResolvedValue(page([person({})]));

    renderPeople();
    await rows();
    await user.click(
      screen.getByRole('combobox', { name: m.people_filter_ministry() }),
    );
    const listbox = await screen.findByRole('listbox');
    const texts = (scope: HTMLElement) =>
      within(scope)
        .getAllByRole('option')
        .map((option) => option.textContent);
    const [broad, ministries] = within(listbox).getAllByRole('group');
    expect(texts(broad)).toEqual(['Todos os ministérios', 'Sem ministério']);
    expect(texts(ministries)).toEqual(['Kids', 'Worship']);
    expect(within(listbox).getAllByRole('separator')).toHaveLength(1);

    const search = screen.getByRole('combobox', {
      name: m.ministry_select_search(),
    });
    await waitFor(() => expect(search).toHaveFocus());
    await user.type(search, 'wor');
    // The broad choices stay listed whatever is typed; the search filters only the Ministries.
    await waitFor(() =>
      expect(texts(listbox)).toEqual([
        'Todos os ministérios',
        'Sem ministério',
        'Worship',
      ]),
    );
    await user.clear(search);
    await user.type(search, 'zzz');
    expect(
      await screen.findByText(m.ministry_select_empty()),
    ).toBeInTheDocument();
    expect(texts(listbox)).toEqual(['Todos os ministérios', 'Sem ministério']);
    await user.clear(search);
    await user.type(search, 'kid');
    await user.click(await screen.findByRole('option', { name: 'Kids' }));

    await waitFor(() =>
      expect(listPeople).toHaveBeenLastCalledWith({ ministryId: KIDS_ID }),
    );
    // The typed text filters the loaded options only; it never reaches the server.
    expect(listPeople).toHaveBeenCalledTimes(2);
    expect(
      screen.getByRole('combobox', { name: m.people_filter_ministry() }),
    ).toHaveTextContent('Kids');
  });

  it('never offers a Ministry leader Sem ministério', async () => {
    const user = userEvent.setup();
    getCallerCapabilities.mockResolvedValue(
      callerCapabilitiesFixture({ ledMinistries: 2 }),
    );
    listPeople.mockResolvedValue(page([person({})]));

    renderPeople();
    await rows();
    await user.click(screen.getByLabelText(m.people_filter_ministry()));
    expect(
      (await screen.findAllByRole('option')).map((o) => o.textContent),
    ).toEqual(['Todos os ministérios', 'Kids', 'Worship']);
  });

  it('gives a leader of one Ministry no Ministry filter (#2063)', async () => {
    getCallerCapabilities.mockResolvedValue(
      callerCapabilitiesFixture({ ledMinistries: 1 }),
    );
    listPeople.mockResolvedValue(
      page([person({})], {
        options: { ministries: [{ id: KIDS_ID, name: 'Kids' }] },
      }),
    );

    renderPeople();
    await rows();

    expect(screen.getByLabelText(m.people_filter_access())).toBeVisible();
    expect(screen.queryByLabelText(m.people_filter_ministry())).toBeNull();
  });

  it('ignores a stale withoutMinistry param and loads unfiltered', async () => {
    listPeople.mockResolvedValue(page([person({})]));

    const { router } = renderPeople('/app/people?withoutMinistry=true');

    await rows();
    expect(listPeople).toHaveBeenCalledWith({});
    expect(listPeople).not.toHaveBeenCalledWith(
      expect.objectContaining({ withoutMinistry: expect.anything() }),
    );
    expect(screen.getByLabelText(m.people_filter_ministry())).toHaveTextContent(
      'Todos os ministérios',
    );
    await userEvent
      .setup()
      .type(screen.getByLabelText(m.people_filter_search()), 'ana');
    await waitFor(() =>
      expect(router.state.location.search).toEqual({ search: 'ana' }),
    );
  });

  it('drops a malformed Ministry value', async () => {
    listPeople.mockResolvedValue(page([person({})]));
    renderPeople('/app/people?ministryId=None');
    await rows();
    expect(listPeople).toHaveBeenCalledWith({});
  });

  it('drops a Ministry the server does not know and loads unfiltered', async () => {
    listPeople.mockImplementation(async (params: { ministryId?: string }) => {
      if (params.ministryId) {
        throw new AxiosError('refused', '404', undefined, undefined, {
          status: 404,
          data: { error: 'NOT_FOUND', message: 'Ministry not found' },
        } as AxiosResponse);
      }
      return page([person({})]);
    });
    const { router } = renderPeople(
      '/app/people?ministryId=11111111-1111-4111-8111-111111111111',
    );

    await rows();
    expect(listPeople).toHaveBeenLastCalledWith({});
    expect(router.state.location.search).toEqual({});
    expect(screen.queryByText(m.people_load_failed())).toBeNull();
  });

  it('retries a failed next page in place', async () => {
    const user = userEvent.setup();
    listPeople
      .mockResolvedValueOnce(page([person({})], { nextCursor: 'c1' }))
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue(page([person({ id: 'mem-2', name: 'Bia Lima' })]));

    renderPeople();
    await rows();
    await user.click(
      screen.getByRole('button', { name: m.invitations_load_more() }),
    );
    expect(await screen.findByText(m.people_load_failed())).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: m.invitations_load_more() }),
    ).not.toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: m.invitations_retry() }),
    );
    await waitFor(async () => expect(await rows()).toHaveLength(2));
    expect(listPeople).toHaveBeenLastCalledWith({ cursor: 'c1' });
    expect(screen.queryByText(m.people_load_failed())).not.toBeInTheDocument();
  });

  it('recovers from a failed load with retry', async () => {
    const user = userEvent.setup();
    listPeople.mockRejectedValueOnce(new Error('boom'));
    listPeople.mockResolvedValue(page([person({})]));

    renderPeople();
    expect(await screen.findByText(m.people_load_failed())).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: m.invitations_retry() }),
    );
    expect(await rows()).toHaveLength(1);
  });

  it('hides cached rows when a refetch is refused', async () => {
    listPeople.mockResolvedValueOnce(page([person({})]));
    const { queryClient } = renderPeople();
    expect(await rows()).toHaveLength(1);

    listPeople.mockRejectedValue(new Error('403'));
    await queryClient.invalidateQueries({ queryKey: ['people'] });

    expect(await screen.findByText(m.people_load_failed())).toBeInTheDocument();
    expect(screen.queryByText('Ana Souza')).not.toBeInTheDocument();
  });

  it('badges Responsável, Administrador and Financeiro, never the Owner as Administrador', async () => {
    listPeople.mockResolvedValue(
      page([
        person({ id: 'o', name: 'Olga Owner', isOwner: true }),
        person({ id: 'a', name: 'Abel Admin', isAdmin: true, isFinance: true }),
        person({ id: 'f', name: 'Fay Finance', isFinance: true }),
        person({ id: 'p', name: 'Pat Plain' }),
      ]),
    );

    renderPeople();

    const badges = (name: string) =>
      Array.from(
        screen
          .getAllByText(name)[0]
          ?.closest('[data-slot="people-name"]')
          ?.querySelectorAll('[data-slot="badge"]') ?? [],
      ).map((badge) => badge.textContent);
    await rows();
    expect(badges('Olga Owner')).toEqual([m.access_role_owner()]);
    expect(badges('Abel Admin')).toEqual([
      m.access_role_admin(),
      m.access_role_finance(),
    ]);
    expect(badges('Fay Finance')).toEqual([m.access_role_finance()]);
    expect(badges('Pat Plain')).toEqual([]);
  });

  it('offers the five Acesso options in order and keeps the choice in the URL', async () => {
    const user = userEvent.setup();
    listPeople.mockResolvedValue(page([person({})]));

    const { router } = renderPeople('/app/people?access=finance');

    await rows();
    expect(listPeople).toHaveBeenCalledWith({ access: 'finance' });
    const select = screen.getByLabelText(m.people_filter_access());
    expect(select).toHaveTextContent(m.access_role_finance());
    await user.click(select);
    await screen.findByRole('option', { name: m.access_role_owner() });
    expect(
      screen.getAllByRole('option').map((option) => option.textContent),
    ).toEqual([
      m.invitations_filter_any(),
      m.access_role_owner(),
      m.access_role_admin(),
      m.access_role_finance(),
      m.ministry_access_level_leader(),
      m.ministry_access_level_volunteer(),
    ]);
    await user.click(
      screen.getByRole('option', { name: m.access_role_owner() }),
    );
    await waitFor(() =>
      expect(router.state.location.search).toEqual({ access: 'owner' }),
    );
    expect(listPeople).toHaveBeenLastCalledWith({ access: 'owner' });
  });

  it('uses pt-BR catalog values by default and English when the locale is English', async () => {
    listPeople.mockResolvedValue(page([person({ isAdmin: true })]));
    const { unmount } = renderPeople();
    const [row] = await rows();
    expect(row).toHaveTextContent('Administrador');
    expect(screen.getByRole('list', { name: 'Pessoas' })).toBeInTheDocument();
    unmount();

    overwriteGetLocale(() => 'en');
    renderPeople();
    const [englishRow] = await rows();
    expect(englishRow).toHaveTextContent('Admin');
    expect(screen.getByLabelText('Name or email')).toBeInTheDocument();
  });
});

describe('Membros tab under Pessoas', () => {
  it('marks Membros active from the URL, keeping its filters, and badges Convites with the pending count', async () => {
    listPeople.mockResolvedValue(page([person({})]));

    renderPeople('/app/people?access=leader');

    const nav = await screen.findByRole('navigation', {
      name: m.people_tabs_label(),
    });
    const members = within(nav).getByRole('link', {
      name: m.people_tab_members(),
    });
    expect(members).toHaveAttribute('href', '/app/people');
    expect(members).toHaveAttribute('aria-current', 'page');
    const invitations = await within(nav).findByRole('link', {
      name: `${m.people_tab_invitations()} ${m.people_tab_invitations_pending_other({ count: 4 })}`,
    });
    expect(invitations).toHaveAttribute('href', '/app/people/invitations');
    expect(invitations).not.toHaveAttribute('aria-current');
    expect(listInvitations).toHaveBeenCalledWith({});
  });

  it('titles the intro Pessoas with the member chips and keeps Convidar pessoa in the body', async () => {
    listPeople.mockResolvedValue(
      page([person({})], { counts: { ...COUNTS, total: 7 } }),
    );

    renderPeople();

    const title = await screen.findByRole('heading', {
      level: 1,
      name: m.nav_people(),
    });
    const intro = title.closest('section') as HTMLElement;
    expect(within(intro).getByText(m.people_description())).toBeVisible();
    expect(
      await within(intro).findByTestId('people-total-chip'),
    ).toHaveTextContent('7');
    expect(within(intro).queryByTestId('invitations-pending-chip')).toBeNull();
    const invite = screen.getByRole('button', {
      name: m.invitations_invite_open(),
    });
    expect(intro).not.toContainElement(invite);
  });

  it('puts the filters and Convidar pessoa on one toolbar, the action after the filters', async () => {
    listPeople.mockResolvedValue(page([person({})]));

    renderPeople();
    await rows();

    const filters = screen.getByRole('form', {
      name: m.people_filters_label(),
    });
    const invite = screen.getByRole('button', {
      name: m.invitations_invite_open(),
    });
    const toolbar = filters.closest('[data-slot="filter-toolbar"]');
    expect(toolbar).toContainElement(invite);
    expect(filters).not.toContainElement(invite);
    expect(
      filters.compareDocumentPosition(invite) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('gives a Volunteer no-access without reading invitations', async () => {
    getCallerCapabilities.mockResolvedValue(
      callerCapabilitiesFixture({ hasVolunteerMembership: true }),
    );

    renderPeople();

    expect(await screen.findByText(m.shell_no_access())).toBeVisible();
    expect(listInvitations).not.toHaveBeenCalled();
  });
});

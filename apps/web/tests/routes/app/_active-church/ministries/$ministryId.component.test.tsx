import { m } from '@church/i18n/messages';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type AxiosResponse } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invitationListQueryKey } from '@/features/invitations/invitation-queries';
import type { GetCallerCapabilities200 } from '@/infrastructure/api/churchAPI.schemas';
import { DEFAULT_CHURCH_ID } from '@/tests/setup/active-church';
import { callerCapabilitiesFixture } from '@/tests/setup/caller-capabilities';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { renderRoute } from '@/tests/setup/render-route';

const getCallerCapabilities = vi.fn();
const listMinistries = vi.fn();
const getMinistry = vi.fn();
const listSectors = vi.fn();
const listMinistryRoles = vi.fn();
const renameMinistry = vi.fn();
const archiveMinistry = vi.fn();
const listMinistryMembers = vi.fn();

vi.mock('@/utils/api-instances', async () => ({
  adminApi: {
    listMinistries: (...args: unknown[]) => listMinistries(...args),
    getMinistry: (...args: unknown[]) => getMinistry(...args),
    listSectors: () => listSectors(),
    listMinistryRoles: () => listMinistryRoles(),
    renameMinistry: (...args: unknown[]) => renameMinistry(...args),
    archiveMinistry: (...args: unknown[]) => archiveMinistry(...args),
    listMinistryMembers: (...args: unknown[]) => listMinistryMembers(...args),
  },
  peopleApi: { getPerson: () => new Promise(() => undefined) },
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

vi.mock('@/components/ui/sonner', () => ({
  Toaster: () => null,
}));

const MINISTRY_ID = '33333333-3333-4333-8333-333333333331';

function ministry(name: string) {
  return {
    id: MINISTRY_ID,
    churchId: 'church-1',
    name,
    defaultDirection: 'all_out',
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
  };
}

function refusal(status: number, data: unknown) {
  return new AxiosError('refused', String(status), undefined, undefined, {
    status,
    data,
  } as AxiosResponse);
}

function signInAs(capabilities: GetCallerCapabilities200) {
  getCallerCapabilities.mockResolvedValue(capabilities);
}

const asAdmin = () =>
  signInAs(callerCapabilitiesFixture({ isChurchAdmin: true }));
const asLeader = () =>
  signInAs(callerCapabilitiesFixture({ ledMinistries: 1 }));

beforeEach(() => {
  vi.clearAllMocks();
  listSectors.mockResolvedValue({ sectors: [] });
  listMinistryRoles.mockResolvedValue({ roles: [] });
  getMinistry.mockResolvedValue(ministry('Worship'));
  listMinistries.mockResolvedValue({ ministries: [ministry('Worship')] });
  listMinistryMembers.mockResolvedValue(membersPage());
});

const BASS = '44444444-4444-4444-8444-444444444441';
const VOCALS = '44444444-4444-4444-8444-444444444442';

interface MemberRow {
  id: string;
  name: string;
  email: string;
  isSelf: boolean;
  ministryAccessLevel: 'leader' | 'volunteer';
  roles: { id: string; name: string; archived: boolean }[];
}

function member(
  overrides: Partial<MemberRow> & Pick<MemberRow, 'id' | 'name'>,
) {
  return {
    email: `${overrides.id}@church.test`,
    isSelf: false,
    ministryAccessLevel: 'volunteer' as const,
    roles: [],
    ...overrides,
  };
}

const ROWS = [
  member({
    id: 'm-ana',
    name: 'Ana Souza',
    roles: [
      { id: BASS, name: 'Baixo', archived: false },
      { id: VOCALS, name: 'Vocal', archived: true },
    ],
  }),
  member({
    id: 'm-me',
    name: 'Bruno Lima',
    isSelf: true,
    ministryAccessLevel: 'leader',
  }),
];

function membersPage({
  items = ROWS,
  nextCursor,
  counts = { total: 7, leaders: 2, volunteers: 5 },
}: {
  items?: MemberRow[];
  nextCursor?: string;
  counts?: { total: number; leaders: number; volunteers: number };
} = {}) {
  return { items, nextCursor, counts };
}

function renderWorkspace(tab = '') {
  return renderRoute({
    initialPath: `/app/ministries/${MINISTRY_ID}${tab}`,
    churchTimezone: 'UTC',
  });
}

async function tabNames() {
  const nav = await screen.findByRole('navigation', {
    name: m.ministry_tabs_label(),
  });
  return within(nav)
    .getAllByRole('link')
    .map((link) => link.textContent);
}

describe('/app/ministries/$ministryId workspace', () => {
  it('shows a skeleton while the Ministry first loads, then keeps it during a refetch', async () => {
    let release: (value: unknown) => void = () => undefined;
    getMinistry.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    asAdmin();
    const { queryClient } = renderWorkspace('/operational');

    const loading = await screen.findByRole('status', {
      name: m.ministry_loading(),
    });
    expect(loading).toHaveAttribute('aria-busy', 'true');
    await waitFor(() => {
      expect(loading.querySelector('[data-slot="skeleton"]')).not.toBeNull();
    });

    getMinistry.mockReturnValue(new Promise(() => undefined));
    release(ministry('Worship'));
    expect(
      await screen.findByRole('heading', { name: 'Worship' }),
    ).toBeVisible();
    await waitFor(() =>
      expect(document.querySelector('[aria-busy="true"]')).toBeNull(),
    );

    const calls = getMinistry.mock.calls.length;
    void queryClient.invalidateQueries();
    await waitFor(() =>
      expect(getMinistry.mock.calls.length).toBeGreaterThan(calls),
    );
    expect(screen.getByRole('heading', { name: 'Worship' })).toBeVisible();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it('keeps the Settings form during a refetch of the Ministry', async () => {
    asAdmin();
    const { queryClient } = renderWorkspace('/settings');
    const name = await screen.findByRole('textbox', {
      name: m.ministries_name_label(),
    });
    expect(name).toHaveValue('Worship');

    getMinistry.mockReturnValue(new Promise(() => undefined));
    const calls = getMinistry.mock.calls.length;
    void queryClient.invalidateQueries();
    await waitFor(() =>
      expect(getMinistry.mock.calls.length).toBeGreaterThan(calls),
    );
    expect(
      screen.getByRole('textbox', { name: m.ministries_name_label() }),
    ).toHaveValue('Worship');
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it('redirects the Ministry root to its Structure tab', async () => {
    asAdmin();

    const { router } = renderWorkspace();

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/app/ministries/${MINISTRY_ID}/operational`,
      ),
    );
    expect(
      await screen.findByRole('heading', { name: 'Worship' }),
    ).toBeVisible();
  });

  it('shows the five routed tabs in order to a ChurchAdmin, Membros right after Estrutura', async () => {
    asAdmin();

    renderWorkspace('/operational');

    expect(await tabNames()).toEqual([
      m.ministry_tab_structure(),
      m.ministry_tab_members(),
      m.ministry_tab_usual_setup(),
      m.ministry_tab_event_groups(),
      m.ministry_tab_settings(),
    ]);
    expect(
      screen.getByRole('link', { name: m.ministry_tab_structure() }),
    ).toHaveAttribute('aria-current', 'page');
  });

  it('hides Settings from a leader and refuses its direct URL', async () => {
    asLeader();

    renderWorkspace('/settings');

    expect(await screen.findByText(m.shell_no_access())).toBeVisible();
    expect(await tabNames()).not.toContain(m.ministry_tab_settings());
    expect(
      screen.queryByLabelText(m.ministries_name_label()),
    ).not.toBeInTheDocument();
  });

  it('renders the not-found state for a 404 without tabs', async () => {
    asAdmin();
    getMinistry.mockRejectedValue(
      refusal(404, { error: 'NOT_FOUND', message: m.error_not_found() }),
    );

    renderWorkspace('/operational');

    expect(await screen.findByText(m.ministry_not_found())).toBeVisible();
    expect(
      screen.queryByRole('navigation', { name: m.ministry_tabs_label() }),
    ).not.toBeInTheDocument();
  });

  it('renders the no-access state for a 403', async () => {
    asLeader();
    getMinistry.mockRejectedValue(
      refusal(403, { error: 'FORBIDDEN', message: m.error_forbidden() }),
    );

    renderWorkspace('/operational');

    expect(await screen.findByText(m.shell_no_access())).toBeVisible();
  });
});

describe('Ministry setup guide and tab bar', () => {
  beforeEach(() => localStorage.clear());

  it('shows the guide for a new Ministry until it is dismissed', async () => {
    asAdmin();
    const user = userEvent.setup();
    renderWorkspace('/operational');

    expect(
      await screen.findByText(m.ministry_setup_guide_title()),
    ).toBeVisible();
    await user.click(
      screen.getByRole('button', { name: m.ministry_setup_guide_dismiss() }),
    );
    expect(screen.queryByText(m.ministry_setup_guide_title())).toBeNull();
  });

  it('hides the guide once the Ministry has a Sector and a Role', async () => {
    asAdmin();
    listSectors.mockResolvedValue({ sectors: [{ id: 's1', name: 'Stage' }] });
    listMinistryRoles.mockResolvedValue({
      roles: [{ id: 'r1', name: 'Singer' }],
    });
    renderWorkspace('/operational');

    await screen.findByRole('heading', { name: 'Worship' });
    await waitFor(() =>
      expect(screen.queryByText(m.ministry_setup_guide_title())).toBeNull(),
    );
    expect(
      screen.queryByRole('button', { name: m.ministry_setup_guide_open() }),
    ).toBeNull();
  });

  it('shows neither the guide nor its reopen button while the Sector and Role reads are pending', async () => {
    asAdmin();
    listSectors.mockReturnValue(new Promise(() => undefined));
    listMinistryRoles.mockReturnValue(new Promise(() => undefined));
    renderWorkspace('/operational');

    await screen.findByRole('heading', { name: 'Worship' });
    expect(screen.queryByText(m.ministry_setup_guide_title())).toBeNull();
    expect(
      screen.queryByRole('button', { name: m.ministry_setup_guide_open() }),
    ).toBeNull();
  });

  it('falls back to the dismissal flag alone when a read fails', async () => {
    asAdmin();
    listSectors.mockRejectedValue(new Error('offline'));
    renderWorkspace('/operational');

    expect(
      await screen.findByText(m.ministry_setup_guide_title()),
    ).toBeVisible();
  });

  it('scrolls the active tab into view on mount', async () => {
    asAdmin();
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    renderWorkspace('/settings');

    await screen.findByRole('heading', { name: 'Worship' });
    await waitFor(() =>
      expect(scrollIntoView).toHaveBeenCalledWith({
        block: 'nearest',
        inline: 'nearest',
      }),
    );
  });

  it('keeps the guide with only a Sector and no Role', async () => {
    asAdmin();
    listSectors.mockResolvedValue({ sectors: [{ id: 's1', name: 'Stage' }] });
    renderWorkspace('/operational');

    expect(
      await screen.findByText(m.ministry_setup_guide_title()),
    ).toBeVisible();
  });

  it('scrolls the tab bar sideways instead of clipping tabs', async () => {
    asAdmin();
    renderWorkspace('/operational');

    const nav = await screen.findByRole('navigation', {
      name: m.ministry_tabs_label(),
    });
    expect(within(nav).getByRole('list')).toHaveClass('overflow-x-auto');
  });
});

describe('Ministry Settings', () => {
  it('renames the Ministry and refreshes its name and the Ministry lists', async () => {
    asAdmin();
    renameMinistry.mockResolvedValue(ministry('Praise'));
    const user = userEvent.setup();
    renderWorkspace('/settings');

    const input = await screen.findByLabelText(m.ministries_name_label());
    expect(input).toHaveValue('Worship');
    const listReadsBefore = listMinistries.mock.calls.length;
    getMinistry.mockResolvedValue(ministry('Praise'));
    await user.clear(input);
    await user.type(input, ' Praise ');
    await user.click(
      screen.getByRole('button', { name: m.ministry_settings_save() }),
    );

    expect(renameMinistry).toHaveBeenCalledWith(MINISTRY_ID, {
      name: 'Praise',
    });
    expect(
      await screen.findByRole('heading', { name: 'Praise' }),
    ).toBeVisible();
    await waitFor(() =>
      expect(listMinistries.mock.calls.length).toBeGreaterThan(listReadsBefore),
    );
  });

  it('shows a name conflict inline and keeps the typed name', async () => {
    asAdmin();
    renameMinistry.mockRejectedValue(
      refusal(409, {
        error: 'MINISTRY_NAME_IN_USE',
        message: m.error_ministry_name_in_use(),
      }),
    );
    const user = userEvent.setup();
    renderWorkspace('/settings');

    const input = await screen.findByLabelText(m.ministries_name_label());
    await user.clear(input);
    await user.type(input, 'Kids');
    await user.click(
      screen.getByRole('button', { name: m.ministry_settings_save() }),
    );

    expect(
      await screen.findByText(m.error_ministry_name_in_use()),
    ).toBeVisible();
    expect(input).toHaveValue('Kids');
    expect(screen.getByRole('heading', { name: 'Worship' })).toBeVisible();
  });
});

describe('Ministry archive', () => {
  const CYCLE_ID = '44444444-4444-4444-8444-444444444441';

  async function confirmArchive() {
    const user = userEvent.setup();
    renderWorkspace('/settings');
    await user.click(
      await screen.findByRole('button', { name: m.ministry_archive_open() }),
    );
    const dialog = await screen.findByRole('alertdialog');
    expect(
      within(dialog).getByText(m.ministry_archive_description()),
    ).toBeVisible();
    await user.click(
      within(dialog).getByRole('button', {
        name: m.ministry_archive_confirm(),
      }),
    );
  }

  it('confirms, archives and returns to the refreshed Ministries list and capabilities', async () => {
    asAdmin();
    archiveMinistry.mockResolvedValue(undefined);
    const { router } = renderWorkspace('/settings');
    await screen.findByLabelText(m.ministries_name_label());
    const capabilityReads = getCallerCapabilities.mock.calls.length;
    listMinistries.mockResolvedValue({ ministries: [] });
    const user = userEvent.setup();

    await user.click(
      screen.getByRole('button', { name: m.ministry_archive_open() }),
    );
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: m.ministry_archive_confirm(),
      }),
    );

    expect(archiveMinistry).toHaveBeenCalledWith(MINISTRY_ID);
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/app/ministries'),
    );
    await waitFor(() =>
      expect(getCallerCapabilities.mock.calls.length).toBeGreaterThan(
        capabilityReads,
      ),
    );
  });

  it('refetches the current Church Invitations after an archive revoked its pending offers', async () => {
    asAdmin();
    archiveMinistry.mockResolvedValue(undefined);
    const { queryClient } = renderWorkspace('/settings');
    const current = invitationListQueryKey({ churchId: DEFAULT_CHURCH_ID });
    const other = invitationListQueryKey({ churchId: 'another-church' });
    queryClient.setQueryData(current, { pages: [], pageParams: [] });
    queryClient.setQueryData(other, { pages: [], pageParams: [] });
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: m.ministry_archive_open() }),
    );
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: m.ministry_archive_confirm(),
      }),
    );

    await waitFor(() =>
      expect(queryClient.getQueryState(current)?.isInvalidated).toBe(true),
    );
    expect(queryClient.getQueryState(other)?.isInvalidated).toBe(false);
  });

  it('archives nothing when the confirmation is cancelled', async () => {
    asAdmin();
    const user = userEvent.setup();
    renderWorkspace('/settings');

    await user.click(
      await screen.findByRole('button', { name: m.ministry_archive_open() }),
    );
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: m.ministries_cancel(),
      }),
    );

    expect(archiveMinistry).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('lists blocking Cycles as new-tab links to their Schedules and stays on Settings', async () => {
    asAdmin();
    archiveMinistry.mockRejectedValue(
      refusal(409, {
        error: 'MINISTRY_IN_USE',
        message: 'localized',
        blockers: [
          {
            kind: 'cycle',
            ministryId: MINISTRY_ID,
            ministryName: 'Worship',
            cycleId: CYCLE_ID,
            cycleName: 'June',
          },
        ],
      }),
    );

    await confirmArchive();

    expect(await screen.findByText(m.error_ministry_in_use())).toBeVisible();
    const link = screen.getByRole('link', { name: 'June' });
    expect(link).toHaveAttribute(
      'href',
      `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    );
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noreferrer');
    expect(screen.getByLabelText(m.ministries_name_label())).toBeVisible();
  });

  it('shows a retryable failure for any other refusal', async () => {
    asAdmin();
    archiveMinistry.mockRejectedValue(refusal(500, {}));

    await confirmArchive();

    expect(await screen.findByText(m.ministry_archive_failed())).toBeVisible();
  });

  it('ships the archive text in English too', () => {
    expect(m.ministry_archive_open({}, { locale: 'en' })).toBe(
      'Archive Ministry',
    );
    expect(m.ministry_archive_open()).not.toBe(
      m.ministry_archive_open({}, { locale: 'en' }),
    );
  });
});

describe('/app/ministries/$ministryId/members', () => {
  async function membersTable() {
    return screen.findByRole('grid', {
      name: m.ministry_members_list_label({ ministry: 'Worship' }),
    });
  }

  function lastQuery() {
    const calls = listMinistryMembers.mock.calls;
    return calls[calls.length - 1];
  }

  it('lists the members with Role badges, "Sem função", "você" and the level, and the server counts', async () => {
    asAdmin();
    renderWorkspace('/members');

    const table = await membersTable();
    expect(
      screen.getByRole('link', { name: m.ministry_tab_members() }),
    ).toHaveAttribute('aria-current', 'page');
    expect(listMinistryMembers).toHaveBeenCalledWith(MINISTRY_ID, {});
    const rows = within(table).getAllByRole('row').slice(1);
    expect(
      rows.map((row) => within(row).getAllByRole('gridcell').length),
    ).toEqual([3, 3]);
    const [ana, me] = rows as [HTMLElement, HTMLElement];
    expect(within(ana).getByRole('rowheader')).toHaveTextContent('Ana Souza');
    expect(within(ana).getByText('Baixo')).toBeVisible();
    expect(
      within(ana).getByText(`Vocal · ${m.people_role_archived()}`),
    ).toBeVisible();
    expect(
      within(ana).getByText(m.ministry_access_level_volunteer()),
    ).toBeVisible();
    expect(within(ana).queryByText(m.ministry_members_you())).toBeNull();
    expect(within(me).getByText(m.ministry_members_you())).toBeVisible();
    expect(within(me).getByText(m.ministry_members_no_roles())).toBeVisible();
    expect(
      within(me).getByText(m.ministry_access_level_leader()),
    ).toBeVisible();
    expect(
      within(me).getByRole('link', {
        name: m.people_view_label({ name: 'Bruno Lima' }),
      }),
    ).toHaveAttribute('href', '/app/people/m-me');
    expect(screen.getByTestId('ministry-members-total-chip')).toHaveTextContent(
      '7',
    );
    expect(
      screen.getByTestId('ministry-members-leaders-chip'),
    ).toHaveTextContent('2');
    expect(
      screen.getByTestId('ministry-members-volunteers-chip'),
    ).toHaveTextContent('5');
  });

  it('is open to the Ministry leader too', async () => {
    asLeader();
    renderWorkspace('/members');
    expect(await membersTable()).toBeVisible();
  });

  it('sends the search to the server and keeps it in the URL', async () => {
    asAdmin();
    const user = userEvent.setup();
    const { router } = renderWorkspace('/members');
    await membersTable();

    await user.type(
      screen.getByRole('searchbox', {
        name: m.ministry_members_filter_search(),
      }),
      '  ana ',
    );
    await waitFor(() =>
      expect(lastQuery()).toEqual([MINISTRY_ID, { search: 'ana' }]),
    );
    expect(router.state.location.search).toEqual({ search: 'ana' });
  });

  it('sends the level and Role filters to the server, offering the active Roles', async () => {
    asAdmin();
    listMinistryRoles.mockResolvedValue({
      roles: [
        { id: BASS, name: 'Baixo' },
        { id: VOCALS, name: 'Vocal' },
      ],
    });
    const user = userEvent.setup();
    const { router } = renderWorkspace('/members');
    await membersTable();

    await user.click(screen.getByLabelText(m.ministry_members_filter_level()));
    await user.click(
      await screen.findByRole('option', {
        name: m.ministry_access_level_leader(),
      }),
    );
    await waitFor(() =>
      expect(lastQuery()).toEqual([MINISTRY_ID, { level: 'leader' }]),
    );

    await user.click(screen.getByLabelText(m.ministry_members_filter_role()));
    expect(
      (await screen.findAllByRole('option')).map((o) => o.textContent),
    ).toEqual([m.ministry_members_filter_all_roles(), 'Baixo', 'Vocal']);
    await user.click(await screen.findByRole('option', { name: 'Vocal' }));
    await waitFor(() =>
      expect(lastQuery()).toEqual([
        MINISTRY_ID,
        { level: 'leader', roleId: VOCALS },
      ]),
    );
    expect(router.state.location.search).toEqual({
      level: 'leader',
      roleId: VOCALS,
    });
  });

  it('restores the filters from the URL and drops malformed ones', async () => {
    asAdmin();
    renderWorkspace(`/members?search=ana&level=leader&roleId=${BASS}`);
    await membersTable();
    expect(listMinistryMembers).toHaveBeenCalledWith(MINISTRY_ID, {
      search: 'ana',
      level: 'leader',
      roleId: BASS,
    });

    listMinistryMembers.mockClear();
    renderWorkspace('/members?level=admin&roleId=nope');
    await waitFor(() =>
      expect(listMinistryMembers).toHaveBeenCalledWith(MINISTRY_ID, {}),
    );
  });

  it("drops a Role filter that is not one of the Ministry's active Roles", async () => {
    asAdmin();
    listMinistryRoles.mockResolvedValue({
      roles: [{ id: BASS, name: 'Baixo' }],
    });
    const { router } = renderWorkspace(
      `/members?level=leader&roleId=${VOCALS}`,
    );
    await waitFor(() =>
      expect(lastQuery()).toEqual([MINISTRY_ID, { level: 'leader' }]),
    );
    expect(router.state.location.search).toEqual({ level: 'leader' });
  });

  it('says the Ministry has no one yet, with no clear-filters button', async () => {
    asAdmin();
    listMinistryMembers.mockResolvedValue(
      membersPage({
        items: [],
        counts: { total: 0, leaders: 0, volunteers: 0 },
      }),
    );
    renderWorkspace('/members');

    expect(await screen.findByText(m.ministry_members_empty())).toBeVisible();
    expect(
      screen.queryByRole('button', { name: m.invitations_clear_filters() }),
    ).toBeNull();
  });

  it('says no one matches the filters and clears them in one tap', async () => {
    asAdmin();
    listMinistryMembers.mockImplementation(
      async (_id: string, params: Record<string, string>) =>
        params.level ? membersPage({ items: [] }) : membersPage(),
    );
    const user = userEvent.setup();
    const { router } = renderWorkspace('/members?level=leader');

    expect(
      await screen.findByText(m.ministry_members_empty_filtered()),
    ).toBeVisible();
    await user.click(
      screen.getByRole('button', { name: m.invitations_clear_filters() }),
    );
    await membersTable();
    expect(lastQuery()).toEqual([MINISTRY_ID, {}]);
    expect(router.state.location.search).toEqual({});
  });

  it('loads more pages by cursor', async () => {
    asAdmin();
    listMinistryMembers.mockImplementation(
      async (_id: string, params: Record<string, string>) =>
        params.cursor
          ? membersPage({
              items: [member({ id: 'm-zoe', name: 'Zoe Reis' })],
            })
          : membersPage({ nextCursor: 'next-1' }),
    );
    const user = userEvent.setup();
    renderWorkspace('/members');
    await membersTable();

    await user.click(
      screen.getByRole('button', { name: m.invitations_load_more() }),
    );
    expect(
      await within(await membersTable()).findByText('Zoe Reis'),
    ).toBeVisible();
    expect(lastQuery()).toEqual([MINISTRY_ID, { cursor: 'next-1' }]);
    expect(
      screen.queryByRole('button', { name: m.invitations_load_more() }),
    ).toBeNull();
  });

  it('opens the person from a phone card that shows the email', async () => {
    asAdmin();
    const user = userEvent.setup();
    const { router } = renderWorkspace('/members');
    await membersTable();

    const cards = screen.getByTestId('ministry-members-mobile-list');
    const card = within(cards).getByRole('link', { name: /Ana Souza/ });
    // The email tells two people with one name apart on a phone too.
    expect(within(card).getByText('m-ana@church.test')).toBeVisible();
    await user.click(card);
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/app/people/m-ana'),
    );
  });

  it('offers Convidar pessoa in the tab body, opening the invite dialog with this Ministry chosen', async () => {
    asLeader();
    listMinistries.mockResolvedValue({
      ministries: [ministry('Worship'), { ...ministry('Kids'), id: 'm-kids' }],
    });
    const user = userEvent.setup();
    renderWorkspace('/members');
    await membersTable();

    const header = screen.getByRole('heading', {
      level: 1,
      name: 'Worship',
    }).parentElement as HTMLElement;
    const invite = screen.getByRole('button', {
      name: m.invitations_invite_open(),
    });
    expect(header).not.toContainElement(invite);
    expect(
      screen
        .getByRole('navigation', { name: m.ministry_tabs_label() })
        .compareDocumentPosition(invite) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    await user.click(invite);
    const dialog = await screen.findByRole('dialog', {
      name: m.invitations_invite_title(),
    });
    await waitFor(() =>
      expect(
        within(dialog).getByRole('combobox', {
          name: m.invitations_invite_ministry_label(),
        }),
      ).toHaveTextContent('Worship'),
    );
  });

  it('offers a retry when the list fails to load', async () => {
    asAdmin();
    listMinistryMembers.mockRejectedValueOnce(new Error('boom'));
    const user = userEvent.setup();
    renderWorkspace('/members');

    expect(
      await screen.findByText(m.ministry_members_load_failed()),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: m.common_retry() }));
    expect(await membersTable()).toBeVisible();
  });
});

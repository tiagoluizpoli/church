import { m } from '@church/i18n/messages';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type AxiosResponse } from 'axios';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { invitationListQueryKey } from '@/features/core/invitations/invitation-queries';
import type { GetCallerCapabilities200 } from '@/infrastructure/api/churchAPI.schemas';
import { DEFAULT_CHURCH_ID } from '@/tests/setup/active-church';
import { callerCapabilitiesFixture } from '@/tests/setup/caller-capabilities';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { BROKEN_IMAGE_URL, stubImageLoading } from '@/tests/setup/fake-image';
import { renderRoute } from '@/tests/setup/render-route';

const getCallerCapabilities = vi.fn();
const listMinistries = vi.fn();
const getMinistry = vi.fn();
const getMinistryScheduling = vi.fn();
const listSectors = vi.fn();
const listMinistryRoles = vi.fn();
const renameMinistry = vi.fn();
const archiveMinistry = vi.fn();
const listMinistryMembers = vi.fn();
const getMinistrySummary = vi.fn();
const listMinistryAddCandidates = vi.fn();
const addMinistryMember = vi.fn();
const undoMinistryMemberAdd = vi.fn();
const getPerson = vi.fn();
const setMinistryRoles = vi.fn();
const changeMinistryAccess = vi.fn();
const endMinistryMembership = vi.fn();
const toastSuccess = vi.fn();
const toastError = vi.fn();

vi.mock('@/utils/api-instances', async () => ({
  adminApi: {
    listMinistries: (...args: unknown[]) => listMinistries(...args),
    getMinistry: (...args: unknown[]) => getMinistry(...args),
    getMinistryScheduling: (...args: unknown[]) =>
      getMinistryScheduling(...args),
    listSectors: () => listSectors(),
    listMinistryRoles: () => listMinistryRoles(),
    renameMinistry: (...args: unknown[]) => renameMinistry(...args),
    archiveMinistry: (...args: unknown[]) => archiveMinistry(...args),
    listMinistryMembers: (...args: unknown[]) => listMinistryMembers(...args),
    getMinistrySummary: (...args: unknown[]) => getMinistrySummary(...args),
    listMinistryAddCandidates: (...args: unknown[]) =>
      listMinistryAddCandidates(...args),
    addMinistryMember: (...args: unknown[]) => addMinistryMember(...args),
    undoMinistryMemberAdd: (...args: unknown[]) =>
      undoMinistryMemberAdd(...args),
  },
  peopleApi: {
    getPerson: (...args: unknown[]) => getPerson(...args),
    setMinistryRoles: (...args: unknown[]) => setMinistryRoles(...args),
    changeMinistryAccess: (...args: unknown[]) => changeMinistryAccess(...args),
    endMinistryMembership: (...args: unknown[]) =>
      endMinistryMembership(...args),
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

vi.mock('sonner', () => ({
  toast: {
    success: (...args: unknown[]) => toastSuccess(...args),
    error: (...args: unknown[]) => toastError(...args),
    info: vi.fn(),
    warning: vi.fn(),
    dismiss: vi.fn(),
  },
}));

vi.mock('@/components/ui/sonner', () => ({
  Toaster: () => null,
}));

const MINISTRY_ID = '33333333-3333-4333-8333-333333333331';
const UNDO_KEY = '66666666-6666-4666-8666-666666666661';

/** An Instant `seconds` from now, as the server answers an undo window's end. */
const inSeconds = (seconds: number) =>
  new Date(Date.now() + seconds * 1000).toISOString();

function ministry(name: string) {
  return {
    id: MINISTRY_ID,
    churchId: 'church-1',
    name,
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
  };
}

function scheduling(state: 'serving' | 'stopping' | 'stopped') {
  return {
    state,
    stopWouldWait: state === 'stopping',
    prepMinutes: 0,
    wrapUpMinutes: 0,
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
  signInAs(callerCapabilitiesFixture({ ledMinistryIds: [MINISTRY_ID] }));
const asOtherLeader = () =>
  signInAs(callerCapabilitiesFixture({ ledMinistries: 1 }));

beforeEach(() => {
  vi.clearAllMocks();
  listSectors.mockResolvedValue({ sectors: [] });
  listMinistryRoles.mockResolvedValue({ roles: [] });
  getMinistry.mockResolvedValue(ministry('Worship'));
  getMinistryScheduling.mockResolvedValue(scheduling('serving'));
  listMinistries.mockResolvedValue({ ministries: [ministry('Worship')] });
  listMinistryMembers.mockResolvedValue(membersPage());
  getMinistrySummary.mockResolvedValue(summary());
  listMinistryAddCandidates.mockResolvedValue(candidatesPage());
  getPerson.mockReturnValue(new Promise(() => undefined));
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

/** The workspace header counts, as GET /ministries/:id/summary answers them. */
function summary(overrides: Partial<Record<string, number>> = {}) {
  return {
    leaders: 2,
    volunteers: 5,
    sectors: 3,
    roles: 4,
    rolesWithoutMembers: 1,
    ...overrides,
  };
}

interface CandidateRow {
  id: string;
  name: string;
  email: string;
  isSelf: boolean;
  volunteersInAnotherChurch: boolean;
  photoUrl: string | null;
}

function candidate(
  overrides: Partial<CandidateRow> & Pick<CandidateRow, 'id' | 'name'>,
) {
  return {
    email: `${overrides.id}@church.test`,
    isSelf: false,
    volunteersInAnotherChurch: false,
    photoUrl: null,
    ...overrides,
  };
}

const CANDIDATES = [
  candidate({ id: 'm-bo', name: 'Bo Both', volunteersInAnotherChurch: true }),
  candidate({ id: 'm-carla', name: 'Carla Dias' }),
  candidate({ id: 'm-self', name: 'Dora Admin', isSelf: true }),
];

function candidatesPage({
  items = CANDIDATES,
  hasCandidates = true,
}: {
  items?: CandidateRow[];
  hasCandidates?: boolean;
} = {}) {
  return { items, hasCandidates };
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

  it('opens on the standard intro panel: the name, what the space is for and the server counts, no buttons', async () => {
    asAdmin();

    renderWorkspace('/operational');

    const title = await screen.findByRole('heading', {
      level: 1,
      name: 'Worship',
    });
    const panel = title.closest('section') as HTMLElement;
    expect(
      within(panel).getByText(m.ministry_workspace_description()),
    ).toBeVisible();
    // A Ministry holds leaders and volunteers, and its structure; no "Pessoas" total.
    await waitFor(() =>
      expect(
        within(panel).getByTestId('ministry-members-leaders-chip'),
      ).toHaveTextContent('2'),
    );
    expect(
      within(panel).getByTestId('ministry-members-volunteers-chip'),
    ).toHaveTextContent('5');
    expect(
      within(panel).getByTestId('ministry-sectors-chip'),
    ).toHaveTextContent('3');
    expect(within(panel).getByTestId('ministry-roles-chip')).toHaveTextContent(
      '4',
    );
    expect(
      within(panel).getByTestId('ministry-roles-without-members-chip'),
    ).toHaveTextContent('1');
    expect(
      within(panel).queryByTestId('ministry-members-total-chip'),
    ).toBeNull();
    expect(getMinistrySummary).toHaveBeenCalledWith(MINISTRY_ID);
    // The Estrutura tab never reads the members list for the header.
    expect(listMinistryMembers).not.toHaveBeenCalled();
    expect(within(panel).queryAllByRole('button')).toHaveLength(0);
    expect(
      panel.compareDocumentPosition(
        screen.getByRole('navigation', { name: m.ministry_tabs_label() }),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('leaves the Roles-with-no-one chip out when every Role has someone', async () => {
    asAdmin();
    getMinistrySummary.mockResolvedValue(summary({ rolesWithoutMembers: 0 }));

    renderWorkspace('/operational');

    expect(await screen.findByTestId('ministry-roles-chip')).toHaveTextContent(
      '4',
    );
    expect(
      screen.queryByTestId('ministry-roles-without-members-chip'),
    ).toBeNull();
  });

  it('offers the setup guide again from the body, below the intro panel', async () => {
    asAdmin();
    localStorage.setItem('ministry-setup-guide-dismissed', 'true');
    const user = userEvent.setup();

    renderWorkspace('/operational');

    const reopen = await screen.findByRole('button', {
      name: m.ministry_setup_guide_open(),
    });
    const panel = screen
      .getByRole('heading', { level: 1, name: 'Worship' })
      .closest('section') as HTMLElement;
    expect(panel).not.toContainElement(reopen);
    expect(
      panel.compareDocumentPosition(reopen) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await user.click(reopen);
    expect(
      await screen.findByText(m.ministry_setup_guide_title()),
    ).toBeVisible();
    localStorage.clear();
  });

  it('hides Settings from the leader of another Ministry and refuses its direct URL', async () => {
    asOtherLeader();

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

  it("shows Scheduling's tabs and guide step from the route, in today's place", async () => {
    asLeader();
    renderWorkspace('/operational');

    const guide = (await screen.findByText(m.ministry_setup_guide_title()))
      .parentElement as HTMLElement;
    expect(
      within(guide)
        .getAllByRole('listitem')
        .map((step) => step.textContent),
    ).toEqual([
      m.ministry_setup_guide_step_sectors(),
      m.ministry_setup_guide_step_roles(),
      m.ministry_setup_guide_step_usual_setup(),
    ]);
    expect(await tabNames()).toEqual([
      m.ministry_tab_structure(),
      m.ministry_tab_members(),
      m.ministry_tab_usual_setup(),
      m.ministry_tab_event_groups(),
      m.ministry_tab_settings(),
    ]);
  });

  it.each([
    ['a ChurchAdmin', asAdmin, [m.ministry_tab_settings()]],
    ['its leader', asLeader, [m.ministry_tab_settings()]],
  ] as const)("hides Scheduling's tabs and guide step of a stopped Ministry from %s", async (_who, signIn, ownTabs) => {
    signIn();
    getMinistryScheduling.mockResolvedValue(scheduling('stopped'));
    renderWorkspace('/operational');

    await waitFor(async () =>
      expect(await tabNames()).toEqual([
        m.ministry_tab_structure(),
        m.ministry_tab_members(),
        ...ownTabs,
      ]),
    );
    const guide = (await screen.findByText(m.ministry_setup_guide_title()))
      .parentElement as HTMLElement;
    expect(
      within(guide)
        .getAllByRole('listitem')
        .map((step) => step.textContent),
    ).toEqual([
      m.ministry_setup_guide_step_sectors(),
      m.ministry_setup_guide_step_roles(),
    ]);
  });

  it.each([
    ['Stopping', () => Promise.resolve(scheduling('stopping'))],
    ['loading', () => new Promise(() => undefined)],
    ['unreadable', () => Promise.reject(refusal(403, {}))],
  ] as const)("keeps Scheduling's tabs and guide step while its part is %s", async (_state, read) => {
    asLeader();
    getMinistryScheduling.mockImplementation(read);
    renderWorkspace('/operational');

    await waitFor(() => expect(getMinistryScheduling).toHaveBeenCalled());
    await act(async () => undefined);
    expect(await tabNames()).toEqual([
      m.ministry_tab_structure(),
      m.ministry_tab_members(),
      m.ministry_tab_usual_setup(),
      m.ministry_tab_event_groups(),
      m.ministry_tab_settings(),
    ]);
    expect(
      await screen.findByText(m.ministry_setup_guide_step_usual_setup()),
    ).toBeVisible();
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

  it('shows a retryable load error instead of the guide when a read fails', async () => {
    asAdmin();
    listSectors.mockRejectedValue(new Error('offline'));
    listMinistryRoles.mockResolvedValue({
      roles: [{ id: BASS, name: 'Baixo' }],
    });
    renderWorkspace('/operational');

    expect(
      await screen.findByText(m.ministry_setup_check_failed()),
    ).toBeVisible();
    expect(screen.queryByText(m.ministry_setup_guide_title())).toBeNull();

    listSectors.mockResolvedValue({ sectors: [{ id: 's1', name: 'Som' }] });
    const alert = screen
      .getByText(m.ministry_setup_check_failed())
      .closest('[role="alert"]') as HTMLElement;
    await userEvent.click(
      within(alert).getByRole('button', { name: m.common_retry() }),
    );
    await waitFor(() =>
      expect(screen.queryByText(m.ministry_setup_check_failed())).toBeNull(),
    );
    expect(screen.queryByText(m.ministry_setup_guide_title())).toBeNull();
  });

  it('says the one Ministry could not be loaded, in the singular', async () => {
    asAdmin();
    getMinistry.mockRejectedValue(new Error('offline'));
    renderWorkspace('/operational');

    expect(await screen.findByText(m.ministry_load_failed())).toBeVisible();
    expect(m.ministry_load_failed()).toBe(
      'Não foi possível carregar o ministério.',
    );
  });

  it('scrolls only the tab bar to the active tab on mount, never the page', async () => {
    asAdmin();
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    const rect = (left: number, right: number) =>
      ({ left, right, top: 0, bottom: 0, width: right - left }) as DOMRect;
    const spy = vi
      .spyOn(Element.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: Element) {
        // The bar spans 0–300px; the active tab (Configurações) sits past its right edge.
        return this.getAttribute('data-status') === 'active'
          ? rect(380, 460)
          : rect(0, 300);
      });
    renderWorkspace('/settings');

    await screen.findByRole('heading', { name: 'Worship' });
    const bar = screen
      .getByRole('navigation', { name: m.ministry_tabs_label() })
      .querySelector('ul') as HTMLUListElement;
    await waitFor(() => expect(bar.scrollLeft).toBe(160));
    expect(scrollIntoView).not.toHaveBeenCalled();
    spy.mockRestore();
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
  // The Módulos card has its own Salvar; this one is the name form's.
  const nameSaveButton = (input: HTMLElement) =>
    within(input.closest('form') as HTMLElement).getByRole('button', {
      name: m.ministry_settings_save(),
    });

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
    await user.click(nameSaveButton(input));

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

  it('rests Salvar while the name is the saved one, and sends nothing', async () => {
    asAdmin();
    const user = userEvent.setup();
    renderWorkspace('/settings');

    const input = await screen.findByLabelText(m.ministries_name_label());
    const save = nameSaveButton(input);
    expect(save).toBeEnabled();
    expect(save).toHaveAttribute('aria-disabled', 'true');
    await user.click(save);
    expect(renameMinistry).not.toHaveBeenCalled();

    await user.type(input, ' team');
    expect(save).not.toHaveAttribute('aria-disabled');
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
    await user.click(nameSaveButton(input));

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
            held: false,
          },
          {
            kind: 'cycle',
            ministryId: MINISTRY_ID,
            ministryName: 'Worship',
            cycleId: 'cycle-held',
            cycleName: 'July',
            held: true,
          },
        ],
      }),
    );

    await confirmArchive();

    expect(await screen.findByText(m.error_ministry_in_use())).toBeVisible();
    // Each Cycle offers only what can be done in it.
    expect(screen.getByText(m.ministry_in_use_free())).toBeVisible();
    expect(screen.getByText(m.ministry_in_use_held())).toBeVisible();
    const link = screen.getByRole('link', { name: /^June/ });
    expect(link).toHaveAttribute(
      'href',
      `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    );
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noreferrer');
    expect(link).toHaveAccessibleName(
      expect.stringContaining(m.sectors_opens_new_tab()),
    );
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

  it('keeps a desktop row on one line: two Role badges, then +N naming the rest', async () => {
    asAdmin();
    listMinistryMembers.mockResolvedValue(
      membersPage({
        items: [
          member({
            id: 'm-ana',
            name: 'Ana Souza',
            roles: [
              { id: 'r-1', name: 'Baixo', archived: false },
              { id: 'r-2', name: 'Vocal', archived: false },
              { id: 'r-3', name: 'Guitarra', archived: false },
              { id: 'r-4', name: 'Teclado', archived: true },
            ],
          }),
        ],
      }),
    );
    renderWorkspace('/members');

    const table = await membersTable();
    const [row] = within(table).getAllByRole('row').slice(1) as [HTMLElement];
    expect(within(row).getByText('Baixo')).toBeVisible();
    expect(within(row).getByText('Vocal')).toBeVisible();
    expect(within(row).getByText('+2')).toBeVisible();
    expect(
      within(row).getByText(`Guitarra, Teclado · ${m.people_role_archived()}`),
    ).toHaveClass('sr-only');
    expect(within(row).queryByText('Guitarra')).toBeNull();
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

  it('never shows "Todas" while a Role filter is applied but the Roles failed to load', async () => {
    asAdmin();
    listMinistryRoles.mockRejectedValue(new Error('offline'));
    renderWorkspace(`/members?roleId=${BASS}`);

    await waitFor(() =>
      expect(lastQuery()).toEqual([MINISTRY_ID, { roleId: BASS }]),
    );
    const role = await screen.findByLabelText(m.ministry_members_filter_role());
    expect(role).not.toHaveTextContent(m.ministry_members_filter_all_roles());
    expect(role).toHaveTextContent(m.ministry_members_filter_role_unknown());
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
      screen.queryByRole('button', { name: m.common_clear_filters() }),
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
      screen.getByRole('button', { name: m.common_clear_filters() }),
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
      screen.getByRole('button', { name: m.common_load_more() }),
    );
    expect(
      await within(await membersTable()).findByText('Zoe Reis'),
    ).toBeVisible();
    expect(lastQuery()).toEqual([MINISTRY_ID, { cursor: 'next-1' }]);
    expect(
      screen.queryByRole('button', { name: m.common_load_more() }),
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

  it('keeps one primary action: Adicionar pessoa filled, Convidar pessoa outlined', async () => {
    asAdmin();
    renderWorkspace('/members');
    await membersTable();

    expect(
      screen.getByRole('button', { name: m.ministry_add_member_open() }),
    ).toHaveClass('bg-primary');
    const invite = screen.getByRole('button', {
      name: m.invitations_invite_open(),
    });
    expect(invite).not.toHaveClass('bg-primary');
    expect(invite).toHaveClass('border-border');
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

describe('/app/ministries/$ministryId/members: row actions', () => {
  const ROLES = [
    { id: BASS, name: 'Baixo' },
    { id: VOCALS, name: 'Vocal' },
  ];

  interface CardHints {
    canEditRoles?: boolean;
    canChangeMinistryAccess?: boolean;
    canEndMembership?: boolean;
  }

  /** Ana's member detail as the server answers it: her Worship card with its hints. */
  function anaDetail(hints: CardHints = {}) {
    return {
      id: 'm-ana',
      name: 'Ana Souza',
      email: 'm-ana@church.test',
      addableMinistries: [],
      volunteersInAnotherChurch: false,
      ministries: [
        {
          membershipId: 'mm-ana-worship',
          ministryId: MINISTRY_ID,
          ministryName: 'Worship',
          ministryAccessLevel: 'volunteer',
          isLastLeader: false,
          roles: [{ id: BASS, name: 'Baixo', archived: false }],
          canEditRoles: true,
          canChangeMinistryAccess: true,
          canDropLeadership: false,
          canEndMembership: true,
          ...hints,
        },
      ],
    };
  }

  async function anaRow() {
    const table = await screen.findByRole('grid', {
      name: m.ministry_members_list_label({ ministry: 'Worship' }),
    });
    return within(table).getByRole('row', { name: /Ana Souza/ });
  }

  async function openMenu() {
    const user = userEvent.setup();
    renderWorkspace('/members');
    const row = await anaRow();
    // Counted before the menu opens: what it reads may refresh the list at once.
    const listReadsBeforeOpen = listMinistryMembers.mock.calls.length;
    await user.click(
      within(row).getByRole('button', {
        name: m.ministry_members_actions_label({ name: 'Ana Souza' }),
      }),
    );
    const menu = await screen.findByRole('menu');
    return { user, row, menu, listReadsBeforeOpen };
  }

  beforeEach(() => {
    listMinistryRoles.mockResolvedValue({ roles: ROLES });
    getPerson.mockResolvedValue(anaDetail());
  });

  it('ends each row with the eye link to the person, then the actions menu', async () => {
    asAdmin();
    renderWorkspace('/members');
    const row = await anaRow();

    const actions = within(row).getAllByRole('gridcell').at(-1) as HTMLElement;
    const view = within(actions).getByRole('link', {
      name: m.people_view_label({ name: 'Ana Souza' }),
    });
    expect(view).toHaveAttribute('href', '/app/people/m-ana');
    const menu = within(actions).getByRole('button', {
      name: m.ministry_members_actions_label({ name: 'Ana Souza' }),
    });
    expect(
      view.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("offers what the server allows on the person's card for this Ministry", async () => {
    asAdmin();
    const { menu } = await openMenu();

    expect(
      (await within(menu).findAllByRole('menuitem')).map(
        (item) => item.textContent,
      ),
    ).toEqual([
      m.people_edit_roles(),
      m.people_make_leader(),
      m.ministry_members_remove(),
    ]);
    expect(getPerson).toHaveBeenCalledWith('m-ana');
  });

  it('leaves out what the server refuses', async () => {
    asLeader();
    getPerson.mockResolvedValue(
      anaDetail({ canChangeMinistryAccess: false, canEndMembership: false }),
    );
    const { menu } = await openMenu();

    expect(
      (await within(menu).findAllByRole('menuitem')).map(
        (item) => item.textContent,
      ),
    ).toEqual([m.people_edit_roles()]);
  });

  it('says so when the server allows nothing', async () => {
    asLeader();
    getPerson.mockResolvedValue(
      anaDetail({
        canEditRoles: false,
        canChangeMinistryAccess: false,
        canEndMembership: false,
      }),
    );
    const { menu } = await openMenu();

    expect(
      await within(menu).findByText(m.ministry_members_actions_none()),
    ).toBeVisible();
    expect(within(menu).queryAllByRole('menuitem')).toHaveLength(0);
  });

  it('says the person already left and refreshes the stale list', async () => {
    asLeader();
    getPerson.mockResolvedValue({ ...anaDetail(), ministries: [] });
    const { menu, listReadsBeforeOpen: reads } = await openMenu();

    expect(
      await within(menu).findByText(m.ministry_members_actions_left()),
    ).toBeVisible();
    expect(
      within(menu).queryByText(m.ministry_members_actions_none()),
    ).toBeNull();
    await waitFor(() =>
      expect(listMinistryMembers.mock.calls.length).toBeGreaterThan(reads),
    );
  });

  it('edits Roles without leaving the Ministry, then refreshes its list', async () => {
    asAdmin();
    setMinistryRoles.mockResolvedValue({ changed: true });
    const { user, menu } = await openMenu();

    await user.click(
      await within(menu).findByRole('menuitem', {
        name: m.people_edit_roles(),
      }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: m.people_edit_roles_title({
        name: 'Ana Souza',
        ministry: 'Worship',
      }),
    });
    await user.click(
      await within(dialog).findByRole('checkbox', { name: 'Vocal' }),
    );
    const listReads = listMinistryMembers.mock.calls.length;
    await user.click(
      within(dialog).getByRole('button', { name: m.people_roles_save() }),
    );

    await waitFor(() =>
      expect(setMinistryRoles).toHaveBeenCalledWith('m-ana', 'mm-ana-worship', {
        roleIds: [BASS, VOCALS],
      }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    await waitFor(() =>
      expect(listMinistryMembers.mock.calls.length).toBeGreaterThan(listReads),
    );
    expect(window.location.pathname).not.toBe('/app/people/m-ana');
  });

  it('makes a volunteer leader from the row', async () => {
    asAdmin();
    changeMinistryAccess.mockResolvedValue({});
    const { user, menu } = await openMenu();

    await user.click(
      await within(menu).findByRole('menuitem', {
        name: m.people_make_leader(),
      }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: m.people_make_leader_title({
        name: 'Ana Souza',
        ministry: 'Worship',
      }),
    });
    const listReads = listMinistryMembers.mock.calls.length;
    await user.click(
      within(dialog).getByRole('button', { name: m.people_make_leader() }),
    );

    await waitFor(() =>
      expect(changeMinistryAccess).toHaveBeenCalledWith(
        'm-ana',
        'mm-ana-worship',
        { accessLevel: 'leader' },
      ),
    );
    await waitFor(() =>
      expect(listMinistryMembers.mock.calls.length).toBeGreaterThan(listReads),
    );
  });

  it('removes the person from the Ministry behind the confirmation', async () => {
    asAdmin();
    endMinistryMembership.mockResolvedValue({});
    const { user, menu } = await openMenu();

    await user.click(
      await within(menu).findByRole('menuitem', {
        name: m.ministry_members_remove(),
      }),
    );
    const dialog = await screen.findByRole('alertdialog', {
      name: m.people_remove_from_ministry_title({
        name: 'Ana Souza',
        ministry: 'Worship',
      }),
    });
    await user.click(
      within(dialog).getByRole('button', {
        name: m.people_remove_from_ministry_confirm(),
      }),
    );

    await waitFor(() =>
      expect(endMinistryMembership).toHaveBeenCalledWith(
        'm-ana',
        'mm-ana-worship',
        {},
      ),
    );
  });

  it('offers the same menu on the phone card', async () => {
    asAdmin();
    const user = userEvent.setup();
    renderWorkspace('/members');
    await anaRow();

    const cards = screen.getByTestId('ministry-members-mobile-list');
    await user.click(
      within(cards).getAllByRole('button', {
        name: m.ministry_members_actions_label({ name: 'Ana Souza' }),
      })[0] as HTMLElement,
    );
    const menu = await screen.findByRole('menu');
    expect(
      await within(menu).findByRole('menuitem', {
        name: m.people_edit_roles(),
      }),
    ).toBeVisible();
  });
});

describe('/app/ministries/$ministryId/members: Adicionar pessoa', () => {
  const ROLES = [
    { id: BASS, name: 'Baixo' },
    { id: VOCALS, name: 'Vocal' },
  ];

  async function openDialog() {
    const user = userEvent.setup();
    renderWorkspace('/members');
    await user.click(
      await screen.findByRole('button', { name: m.ministry_add_member_open() }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: m.ministry_add_member_title({ ministry: 'Worship' }),
    });
    return { user, dialog };
  }

  async function candidateList(dialog: HTMLElement) {
    return within(dialog).findByRole('radiogroup', {
      name: m.ministry_add_member_candidates_label({ ministry: 'Worship' }),
    });
  }

  beforeEach(() => {
    listMinistryRoles.mockResolvedValue({ roles: ROLES });
  });

  it('shows each candidate’s photo in the list, and initials without one or when it fails', async () => {
    stubImageLoading({ broken: [BROKEN_IMAGE_URL] });
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    asAdmin();
    listMinistryAddCandidates.mockResolvedValue(
      candidatesPage({
        items: [
          candidate({
            id: 'm-carla',
            name: 'Carla Dias',
            photoUrl: 'https://storage.test/carla.webp',
          }),
          candidate({ id: 'm-eva', name: 'Eva Faria' }),
          candidate({
            id: 'm-gil',
            name: 'Gil Horta',
            photoUrl: BROKEN_IMAGE_URL,
          }),
        ],
      }),
    );
    const { dialog } = await openDialog();
    const list = await candidateList(dialog);
    const rowOf = (name: RegExp) =>
      within(list).getByRole('radio', { name }).closest('label') as HTMLElement;

    await waitFor(() =>
      expect(rowOf(/Carla Dias/).querySelector('img')).toHaveAttribute(
        'src',
        'https://storage.test/carla.webp',
      ),
    );
    expect(rowOf(/Carla Dias/).querySelector('img')).toHaveAttribute('alt', '');
    expect(
      rowOf(/Carla Dias/).querySelector('[data-slot="avatar"]'),
    ).toHaveClass('rounded-md');
    expect(within(rowOf(/Carla Dias/)).queryByText('CD')).toBeNull();
    for (const [name, initials] of [
      [/Eva Faria/, 'EF'],
      [/Gil Horta/, 'GH'],
    ] as const) {
      expect(within(rowOf(name)).getByText(initials)).toBeInTheDocument();
      expect(rowOf(name).querySelector('img')).toBeNull();
    }
  });

  it('keeps the picked person’s photo on the phone card', async () => {
    stubImageLoading({ broken: [BROKEN_IMAGE_URL] });
    const desktop = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      ...desktop(query),
      matches: false,
    })) as typeof window.matchMedia;
    onTestFinished(() => {
      window.matchMedia = desktop;
      vi.unstubAllGlobals();
    });
    asAdmin();
    listMinistryAddCandidates.mockResolvedValue(
      candidatesPage({
        items: [
          candidate({
            id: 'm-carla',
            name: 'Carla Dias',
            photoUrl: 'https://storage.test/carla.webp',
          }),
        ],
      }),
    );
    const { user, dialog } = await openDialog();
    const list = await candidateList(dialog);

    await user.click(within(list).getByRole('radio', { name: /Carla Dias/ }));

    // The list gave way to the card, so this image is the card's own.
    expect(list).not.toBeInTheDocument();
    await waitFor(() =>
      expect(dialog.querySelector('img')).toHaveAttribute(
        'src',
        'https://storage.test/carla.webp',
      ),
    );
    expect(dialog.querySelector('img')).toHaveAttribute('alt', '');
  });

  it('adds a picked Church Member at volunteer level with a Role, then refreshes the list and counts', async () => {
    asAdmin();
    addMinistryMember.mockResolvedValue({
      memberId: 'm-carla',
      membershipId: '55555555-5555-4555-8555-555555555551',
      ministry: { id: MINISTRY_ID, name: 'Worship' },
      ministryAccessLevel: 'volunteer',
      roles: [{ id: VOCALS, name: 'Vocal', archived: false }],
      notificationPending: true,
      undoWindow: { undoKey: UNDO_KEY, endsAt: inSeconds(10) },
    });
    const { user, dialog } = await openDialog();
    const list = await candidateList(dialog);
    expect(listMinistryAddCandidates).toHaveBeenCalledWith(MINISTRY_ID, {});

    // Nothing is picked yet: the right column waits and the add is off.
    expect(
      within(dialog).getByText(m.ministry_add_member_pick_first()),
    ).toBeVisible();
    const submit = within(dialog).getByRole('button', {
      name: m.ministry_add_member_submit(),
    });
    expect(submit).toBeDisabled();

    await user.click(within(list).getByRole('radio', { name: /Carla Dias/ }));
    // A ChurchAdmin chooses the level from two described options.
    expect(
      within(dialog).getByRole('radio', {
        name: new RegExp(m.ministry_access_level_volunteer()),
      }),
    ).toBeChecked();
    expect(
      within(dialog).getByRole('radio', {
        name: new RegExp(m.ministry_access_level_leader()),
      }),
    ).not.toBeChecked();
    // At volunteer level the one hint carries the rule and the disabled add points to it.
    const named = within(dialog).getByRole('button', {
      name: m.ministry_add_member_submit_named({ name: 'Carla' }),
    });
    expect(named).toBeDisabled();
    expect(named).toHaveAccessibleDescription(
      m.ministry_add_member_role_required(),
    );

    await user.click(within(dialog).getByRole('checkbox', { name: 'Vocal' }));
    expect(
      within(dialog).getByRole('checkbox', { name: 'Vocal' }),
    ).toBeChecked();
    listMinistryMembers.mockResolvedValue(
      membersPage({ counts: { total: 8, leaders: 2, volunteers: 6 } }),
    );
    getMinistrySummary.mockResolvedValue(summary({ volunteers: 6 }));
    await user.click(named);

    await waitFor(() =>
      expect(addMinistryMember).toHaveBeenCalledWith(MINISTRY_ID, {
        memberId: 'm-carla',
        ministryAccessLevel: 'volunteer',
        roleIds: [VOCALS],
      }),
    );
    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith(
        m.ministry_add_member_added({
          name: 'Carla Dias',
          ministry: 'Worship',
        }),
        expect.objectContaining({
          action: expect.objectContaining({ label: m.undo_toast_action() }),
        }),
      ),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() =>
      expect(
        screen.getByTestId('ministry-members-volunteers-chip'),
      ).toHaveTextContent('6'),
    );
  });

  /** Adds Carla as a volunteer singer and answers the toast the add showed. */
  async function addCarla(endsAt: string) {
    asAdmin();
    addMinistryMember.mockResolvedValue({
      memberId: 'm-carla',
      membershipId: '55555555-5555-4555-8555-555555555551',
      ministry: { id: MINISTRY_ID, name: 'Worship' },
      ministryAccessLevel: 'volunteer',
      roles: [{ id: VOCALS, name: 'Vocal', archived: false }],
      notificationPending: true,
      undoWindow: { undoKey: UNDO_KEY, endsAt },
    });
    const { user, dialog } = await openDialog();
    const list = await candidateList(dialog);
    await user.click(within(list).getByRole('radio', { name: /Carla Dias/ }));
    await user.click(within(dialog).getByRole('checkbox', { name: 'Vocal' }));
    await user.click(
      within(dialog).getByRole('button', {
        name: m.ministry_add_member_submit_named({ name: 'Carla' }),
      }),
    );
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledOnce());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const [message, options] = toastSuccess.mock.calls[0] as [
      string,
      {
        description: ReactNode;
        duration: number;
        action: { label: string; onClick: () => void };
      },
    ];
    return { message, options };
  }

  it('says when Carla gets her notice, counted from the window the add answered, and offers Desfazer', async () => {
    const { message, options } = await addCarla(inSeconds(7));

    expect(message).toBe(
      m.ministry_add_member_added({ name: 'Carla Dias', ministry: 'Worship' }),
    );
    expect(options.action.label).toBe(m.undo_toast_action());
    // The toast lives until the server's window end, never a client setting.
    expect(options.duration).toBeGreaterThan(6000);
    expect(options.duration).toBeLessThanOrEqual(7000);
    render(<>{options.description}</>);
    expect(
      screen.getByText(
        m.undo_toast_notice_person_other({ names: 'Carla Dias', count: 7 }),
      ),
    ).toBeVisible();
  });

  it('Desfazer calls the undo endpoint with the add’s key and the list refreshes', async () => {
    undoMinistryMemberAdd.mockResolvedValue(null);
    getMinistrySummary.mockResolvedValue(summary({ volunteers: 6 }));
    const { options } = await addCarla(inSeconds(10));
    await waitFor(() =>
      expect(
        screen.getByTestId('ministry-members-volunteers-chip'),
      ).toHaveTextContent('6'),
    );
    getMinistrySummary.mockResolvedValue(summary());

    await act(async () => options.action.onClick());

    expect(undoMinistryMemberAdd).toHaveBeenCalledExactlyOnceWith(
      MINISTRY_ID,
      '55555555-5555-4555-8555-555555555551',
      { undoKey: UNDO_KEY },
    );
    await waitFor(() =>
      expect(
        screen.getByTestId('ministry-members-volunteers-chip'),
      ).toHaveTextContent('5'),
    );
    expect(toastError).not.toHaveBeenCalled();
  });

  it('says plainly that a refused Desfazer changed nothing and the remove is the way back', async () => {
    undoMinistryMemberAdd.mockRejectedValue(
      refusal(409, { error: 'UNDO_WINDOW_CLOSED' }),
    );
    const { options } = await addCarla(inSeconds(10));

    await act(async () => options.action.onClick());

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledExactlyOnceWith(
        m.ministry_add_member_undo_refused({ name: 'Carla Dias' }),
      ),
    );
  });

  it('lets a ChurchAdmin add someone as Ministry leader with no Role', async () => {
    asAdmin();
    addMinistryMember.mockResolvedValue({
      memberId: 'm-self',
      membershipId: '55555555-5555-4555-8555-555555555552',
      ministry: { id: MINISTRY_ID, name: 'Worship' },
      ministryAccessLevel: 'leader',
      roles: [],
      notificationPending: false,
      undoWindow: { undoKey: UNDO_KEY, endsAt: inSeconds(10) },
    });
    const { user, dialog } = await openDialog();
    const list = await candidateList(dialog);
    const self = within(list).getByRole('radio', { name: /Dora Admin/ });
    expect(self).toHaveAccessibleName(
      expect.stringContaining(m.ministry_members_you()),
    );

    await user.click(self);
    await user.click(
      within(dialog).getByRole('radio', {
        name: new RegExp(m.ministry_access_level_leader()),
      }),
    );
    expect(
      within(dialog).getByText(m.ministry_add_member_leader_roles_optional()),
    ).toBeVisible();
    await user.click(
      within(dialog).getByRole('button', {
        name: m.ministry_add_member_submit_named({ name: 'Dora' }),
      }),
    );

    await waitFor(() =>
      expect(addMinistryMember).toHaveBeenCalledWith(MINISTRY_ID, {
        memberId: 'm-self',
        ministryAccessLevel: 'leader',
        roleIds: [],
      }),
    );
    // Adding yourself gets the same Desfazer toast.
    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith(
        m.ministry_add_member_added_self({ ministry: 'Worship' }),
        expect.objectContaining({
          action: expect.objectContaining({ label: m.undo_toast_action() }),
        }),
      ),
    );
  });

  /** Dora, a ChurchAdmin, adds herself as leader and answers the toast the add showed. */
  async function addSelf(endsAt: string) {
    asAdmin();
    addMinistryMember.mockResolvedValue({
      memberId: 'm-self',
      membershipId: '55555555-5555-4555-8555-555555555552',
      ministry: { id: MINISTRY_ID, name: 'Worship' },
      ministryAccessLevel: 'leader',
      roles: [],
      notificationPending: false,
      undoWindow: { undoKey: UNDO_KEY, endsAt },
    });
    const { user, dialog } = await openDialog();
    const list = await candidateList(dialog);
    await user.click(within(list).getByRole('radio', { name: /Dora Admin/ }));
    await user.click(
      within(dialog).getByRole('radio', {
        name: new RegExp(m.ministry_access_level_leader()),
      }),
    );
    await user.click(
      within(dialog).getByRole('button', {
        name: m.ministry_add_member_submit_named({ name: 'Dora' }),
      }),
    );
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledOnce());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const [message, options] = toastSuccess.mock.calls[0] as [
      string,
      {
        description: ReactNode;
        duration: number;
        action: { label: string; onClick: () => void };
      },
    ];
    return { message, options };
  }

  it('offers Desfazer after a self-add too, saying nobody gets a notice instead of when', async () => {
    undoMinistryMemberAdd.mockResolvedValue(null);
    const { message, options } = await addSelf(inSeconds(7));

    expect(message).toBe(
      m.ministry_add_member_added_self({ ministry: 'Worship' }),
    );
    expect(options.action.label).toBe(m.undo_toast_action());
    expect(options.duration).toBeGreaterThan(6000);
    expect(options.duration).toBeLessThanOrEqual(7000);
    const notice = render(<>{options.description}</>);
    // Only that line: no "recebe um aviso em N segundos" for a self-add.
    expect(notice.container.textContent).toBe(m.undo_toast_no_notice());
    notice.unmount();

    await act(async () => options.action.onClick());

    expect(undoMinistryMemberAdd).toHaveBeenCalledExactlyOnceWith(
      MINISTRY_ID,
      '55555555-5555-4555-8555-555555555552',
      { undoKey: UNDO_KEY },
    );
    expect(toastError).not.toHaveBeenCalled();
  });

  it('says plainly that a refused Desfazer of a self-add changed nothing', async () => {
    undoMinistryMemberAdd.mockRejectedValue(
      refusal(409, { error: 'UNDO_WINDOW_CLOSED' }),
    );
    const { options } = await addSelf(inSeconds(10));

    await act(async () => options.action.onClick());

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledExactlyOnceWith(
        m.ministry_add_member_undo_refused_self(),
      ),
    );
  });

  it('greys out someone who volunteers in another Church, email and reason still shown', async () => {
    asAdmin();
    const { user, dialog } = await openDialog();
    const list = await candidateList(dialog);

    const bo = within(list).getByRole('radio', { name: /Bo Both/ });
    expect(bo).toHaveAttribute('aria-disabled', 'true');
    await user.click(within(list).getByText('Bo Both'));
    expect(bo).not.toBeChecked();
    expect(
      within(dialog).getByText(m.ministry_add_member_pick_first()),
    ).toBeVisible();
    expect(bo).toHaveAccessibleName(
      expect.stringContaining(m.ministry_add_member_volunteers_elsewhere()),
    );
    expect(within(list).getByText('m-bo@church.test')).toBeVisible();
  });

  it('shows a Ministry leader "Entra como voluntário" instead of a level choice', async () => {
    asLeader();
    const { user, dialog } = await openDialog();
    const list = await candidateList(dialog);
    await user.click(within(list).getByRole('radio', { name: /Carla Dias/ }));

    expect(
      within(dialog).getByText(m.ministry_add_member_as_volunteer()),
    ).toBeVisible();
    expect(
      within(dialog).queryByRole('radio', {
        name: new RegExp(m.ministry_access_level_leader()),
      }),
    ).toBeNull();
  });

  it('searches on the server, and says when no one matches or everyone is already here', async () => {
    asAdmin();
    listMinistryAddCandidates.mockImplementation(
      async (_id: string, params: Record<string, string>) =>
        params.search ? candidatesPage({ items: [] }) : candidatesPage(),
    );
    const { user, dialog } = await openDialog();
    await candidateList(dialog);

    await user.type(
      within(dialog).getByRole('searchbox', {
        name: m.ministry_add_member_who(),
      }),
      ' zé ',
    );
    await waitFor(() =>
      expect(listMinistryAddCandidates).toHaveBeenLastCalledWith(MINISTRY_ID, {
        search: 'zé',
      }),
    );
    expect(
      await within(dialog).findByText(
        m.ministry_add_member_no_match({ search: 'zé', ministry: 'Worship' }),
      ),
    ).toBeVisible();
    expect(
      within(dialog).getByRole('link', {
        name: m.ministry_add_member_invite_link(),
      }),
    ).toHaveAttribute('href', '/app/people');
  });

  it('keeps the picked person listed, and picked, when a search leaves them out', async () => {
    asAdmin();
    listMinistryAddCandidates.mockImplementation(
      async (_id: string, params: Record<string, string>) =>
        params.search
          ? candidatesPage({ items: [CANDIDATES[2]] })
          : candidatesPage(),
    );
    const { user, dialog } = await openDialog();
    const list = await candidateList(dialog);
    await user.click(within(list).getByRole('radio', { name: /Carla Dias/ }));

    await user.type(
      within(dialog).getByRole('searchbox', {
        name: m.ministry_add_member_who(),
      }),
      'dora',
    );
    await waitFor(() =>
      expect(listMinistryAddCandidates).toHaveBeenLastCalledWith(MINISTRY_ID, {
        search: 'dora',
      }),
    );
    const filtered = await candidateList(dialog);
    await within(filtered).findByRole('radio', { name: /Dora Admin/ });
    expect(within(filtered).getAllByRole('radio')).toHaveLength(2);
    expect(
      within(filtered).getByRole('radio', { name: /Carla Dias/ }),
    ).toBeChecked();
  });

  it('says the whole Church is already in the Ministry', async () => {
    asAdmin();
    listMinistryAddCandidates.mockResolvedValue(
      candidatesPage({ items: [], hasCandidates: false }),
    );
    const { dialog } = await openDialog();

    expect(
      await within(dialog).findByText(
        m.ministry_add_member_everyone_here({ ministry: 'Worship' }),
      ),
    ).toBeVisible();
  });

  it('says the person could not be added when the server fails, not its generic message', async () => {
    asAdmin();
    addMinistryMember.mockRejectedValue(
      refusal(500, { error: 'INTERNAL', message: 'Algo deu errado.' }),
    );
    const { user, dialog } = await openDialog();
    const list = await candidateList(dialog);
    await user.click(within(list).getByRole('radio', { name: /Carla Dias/ }));
    await user.click(within(dialog).getByRole('checkbox', { name: 'Baixo' }));
    await user.click(
      within(dialog).getByRole('button', {
        name: m.ministry_add_member_submit_named({ name: 'Carla' }),
      }),
    );

    expect(
      await within(dialog).findByText(m.ministry_add_member_failed()),
    ).toBeVisible();
    expect(within(dialog).queryByText('Algo deu errado.')).toBeNull();
  });

  it("shows the server's refusal in the dialog and keeps it open", async () => {
    asAdmin();
    addMinistryMember.mockRejectedValue(
      refusal(409, {
        error: 'ALREADY_MINISTRY_MEMBER',
        message: 'Esta pessoa já faz parte deste ministério.',
      }),
    );
    const { user, dialog } = await openDialog();
    const list = await candidateList(dialog);
    await user.click(within(list).getByRole('radio', { name: /Carla Dias/ }));
    await user.click(within(dialog).getByRole('checkbox', { name: 'Baixo' }));
    await user.click(
      within(dialog).getByRole('button', {
        name: m.ministry_add_member_submit_named({ name: 'Carla' }),
      }),
    );

    expect(
      await within(dialog).findByText(
        'Esta pessoa já faz parte deste ministério.',
      ),
    ).toBeVisible();
    expect(screen.getByRole('dialog')).toBeVisible();
    expect(toastSuccess).not.toHaveBeenCalled();
  });
});

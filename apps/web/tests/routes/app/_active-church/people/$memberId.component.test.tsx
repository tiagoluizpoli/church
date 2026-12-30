import { m } from '@church/i18n/messages';
import { overwriteGetLocale } from '@church/i18n/runtime';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GetPerson200 } from '@/infrastructure/api/churchAPI.schemas';
import { callerCapabilitiesFixture } from '@/tests/setup/caller-capabilities';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { renderRoute } from '@/tests/setup/render-route';

const getCallerCapabilities = vi.fn();
const getPerson = vi.fn();
const listPeople = vi.fn();
const listMinistries = vi.fn();
const listMinistryRoles = vi.fn();
const mintMinistryInvitation = vi.fn();
const addMinistryMember = vi.fn();
const undoMinistryMemberAdd = vi.fn();
const toastSuccess = vi.fn();

vi.mock('@/utils/api-instances', async () => ({
  peopleApi: {
    getPerson: (...args: unknown[]) => getPerson(...args),
    listPeople: (...args: unknown[]) => listPeople(...args),
  },
  adminApi: {
    listMinistries: (...args: unknown[]) => listMinistries(...args),
    listMinistryRoles: (...args: unknown[]) => listMinistryRoles(...args),
    mintMinistryInvitation: (...args: unknown[]) =>
      mintMinistryInvitation(...args),
    addMinistryMember: (...args: unknown[]) => addMinistryMember(...args),
    undoMinistryMemberAdd: (...args: unknown[]) =>
      undoMinistryMemberAdd(...args),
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

// A small stand-in that still renders the real breadcrumb overrides the layout computes.
vi.mock('@/components/app-shell', () => ({
  AppShell: ({
    children,
    breadcrumbOverrides,
  }: ChildrenProps & {
    breadcrumbOverrides?: { segment: string; label: string | null }[];
  }) => (
    <>
      <div data-testid="breadcrumb-overrides">
        {JSON.stringify(breadcrumbOverrides ?? [])}
      </div>
      {children}
    </>
  ),
}));

vi.mock('@/components/theme-provider', () => ({
  ThemeProvider: ({ children }: ChildrenProps) => children,
}));

vi.mock('@/components/ui/sonner', () => ({ Toaster: () => null }));

vi.mock('sonner', () => ({
  toast: {
    success: (...args: unknown[]) => toastSuccess(...args),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
    dismiss: vi.fn(),
  },
}));

function detail(overrides: Partial<GetPerson200> = {}): GetPerson200 {
  return {
    id: 'mem-1',
    name: 'Ana Souza',
    email: 'ana@example.com',
    addableMinistries: [
      { id: 'm-kids', name: 'Kids' },
      { id: 'm-youth', name: 'Youth' },
    ],
    volunteersInAnotherChurch: false,
    churchAccess: {
      accessLevel: 'member',
      isOwner: false,
      isSelf: false,
      canGiveRoles: true,
      roles: [],
      givableRoles: ['admin'],
      ownershipTransfer: { pending: null, start: null },
    },
    ministries: [
      {
        membershipId: 'mm-1',
        ministryId: 'm-worship',
        ministryName: 'Worship',
        ministryAccessLevel: 'leader',
        isLastLeader: false,
        leaderSince: null,
        roles: [
          { id: 'r1', name: 'Singer', archived: false },
          { id: 'r2', name: 'Drummer', archived: true },
        ],
        canEditRoles: false,
        canEndMembership: false,
        canChangeMinistryAccess: false,
        canDropLeadership: false,
      },
    ],
    ...overrides,
  };
}

function refusal(status: number) {
  return new AxiosError('refused', String(status), undefined, undefined, {
    status,
  } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  getCallerCapabilities.mockResolvedValue(
    callerCapabilitiesFixture({ isChurchAdmin: true }),
  );
  listMinistries.mockResolvedValue({
    ministries: [{ id: 'm-worship', name: 'Worship' }],
  });
  listMinistryRoles.mockResolvedValue({
    roles: [{ id: 'r-singer', name: 'Singer' }],
  });
  mintMinistryInvitation.mockResolvedValue({ id: 'offer' });
  addMinistryMember.mockResolvedValue({
    ministry: { id: 'm-kids', name: 'Kids' },
  });
});

afterEach(() => overwriteGetLocale(() => 'pt-BR'));

const open = (id = 'mem-1', tab = '') =>
  renderRoute({
    initialPath: `/app/people/${id}${tab}`,
    churchTimezone: 'UTC',
  });

const ministriesTable = (name = 'Ana Souza') =>
  screen.findByRole('grid', { name: m.person_ministries_list_label({ name }) });

async function ministryRow(ministry: string) {
  return within(await ministriesTable()).getByRole('row', {
    name: new RegExp(ministry),
  });
}

const kidsVolunteer = (
  hints: Partial<GetPerson200['ministries'][number]> = {},
): GetPerson200['ministries'][number] => ({
  membershipId: 'mm-kids',
  ministryId: 'm-kids',
  ministryName: 'Kids',
  ministryAccessLevel: 'volunteer',
  isLastLeader: false,
  leaderSince: null,
  roles: [{ id: 'r-singer', name: 'Singer', archived: false }],
  canEditRoles: true,
  canEndMembership: true,
  canChangeMinistryAccess: true,
  canDropLeadership: false,
  ...hints,
});

describe('Member detail', () => {
  it('shows a skeleton on first load, then keeps the data during a refetch', async () => {
    let release: (value: unknown) => void = () => undefined;
    getPerson.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const { queryClient } = open();

    const busy = await screen.findByRole('status', {
      name: m.person_loading(),
    });
    expect(busy).toHaveAttribute('aria-busy', 'true');
    await waitFor(() => {
      expect(busy.querySelector('[data-slot="skeleton"]')).not.toBeNull();
    });

    getPerson.mockReturnValue(new Promise(() => undefined));
    release(detail());
    expect(
      await screen.findByRole('heading', { name: 'Ana Souza', level: 1 }),
    ).toBeInTheDocument();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();

    void queryClient.invalidateQueries();
    await waitFor(() => expect(getPerson).toHaveBeenCalledTimes(2));
    expect(
      screen.getByRole('heading', { name: 'Ana Souza', level: 1 }),
    ).toBeInTheDocument();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it('opens on the intro panel: name, email, and the Ministérios, Lidera and Acesso facts', async () => {
    getPerson.mockResolvedValue(detail());

    open();

    expect(
      await screen.findByRole('heading', { name: 'Ana Souza', level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByText('ana@example.com')).toBeInTheDocument();
    const facts = screen.getByRole('list', {
      name: m.person_facts_label({ name: 'Ana Souza' }),
    });
    expect(
      within(facts)
        .getAllByRole('listitem')
        .map((fact) => fact.textContent),
    ).toEqual([
      `${m.person_fact_ministries()}1`,
      `${m.person_fact_leads()}Worship`,
      `${m.person_fact_access()}Membro`,
    ]);
    expect(getPerson).toHaveBeenCalledWith('mem-1');
  });

  it.each([
    {
      who: 'the Owner',
      isOwner: true,
      roles: ['owner'],
      chip: () => m.access_role_owner(),
    },
    {
      who: 'the Owner with Finance',
      isOwner: true,
      roles: ['owner', 'finance'],
      chip: () => `${m.access_role_owner()}, ${m.access_role_finance()}`,
    },
    {
      who: 'an Admin with Finance',
      isOwner: false,
      roles: ['admin', 'finance'],
      chip: () => `${m.access_role_admin()}, ${m.access_role_finance()}`,
    },
    {
      who: 'a Member with Finance',
      isOwner: false,
      roles: ['finance'],
      chip: () => m.access_role_finance(),
    },
  ])('names in the Acesso chip the Church-wide roles $who holds, as the Acesso tab does', async ({
    isOwner,
    roles,
    chip,
  }) => {
    getPerson.mockResolvedValue(
      detail({
        churchAccess: {
          accessLevel:
            roles.includes('finance') && !isOwner && roles.length === 1
              ? 'member'
              : 'admin',
          isOwner,
          isSelf: false,
          canGiveRoles: true,
          // As the server sends them: Owner, Admin, then the Modules' roles.
          roles: roles.map((role) => ({
            role,
            since: null,
            canTakeAway: false,
          })),
          givableRoles: [],
          ownershipTransfer: { pending: null, start: null },
        },
      }),
    );

    open('mem-1', '/access');

    expect(await screen.findByTestId('person-access-chip')).toHaveTextContent(
      `${m.person_fact_access()}${chip()}`,
    );
    const access = await screen.findByRole('grid', {
      name: m.person_access_list_label({ name: 'Ana Souza' }),
    });
    for (const name of chip().split(', ')) {
      expect(within(access).getByText(name)).toBeVisible();
    }
  });

  it('lists up to two led Ministries in Lidera, then +N, and says Nenhum for none', async () => {
    const leads = (name: string) =>
      kidsVolunteer({
        membershipId: `mm-${name}`,
        ministryId: `m-${name}`,
        ministryName: name,
        ministryAccessLevel: 'leader',
      });
    getPerson.mockResolvedValue(
      detail({
        ministries: [
          leads('Louvor'),
          kidsVolunteer(),
          leads('Mídia'),
          leads('Diaconia'),
          leads('Recepção'),
        ],
      }),
    );

    open();

    const facts = await screen.findByRole('list', {
      name: m.person_facts_label({ name: 'Ana Souza' }),
    });
    const [ministries, led] = within(facts).getAllByRole('listitem');
    expect(ministries).toHaveTextContent(`${m.person_fact_ministries()}5`);
    expect(led).toHaveTextContent(
      `${m.person_fact_leads()}Louvor, Mídia ${m.person_fact_leads_more({ count: 2 })}`,
    );
    // The names the +N stands for are read out.
    expect(
      within(led as HTMLElement).getByText(', Diaconia, Recepção'),
    ).toHaveClass('sr-only');
  });

  it('shows no chip for leading nothing (#2063)', async () => {
    getPerson.mockResolvedValue(detail({ ministries: [kidsVolunteer()] }));

    open();

    await screen.findByRole('list', {
      name: m.person_facts_label({ name: 'Ana Souza' }),
    });
    // No "Lidera Nenhum": a 0 is not shown (#2063).
    expect(screen.queryByTestId('person-leads-chip')).toBeNull();
  });

  it('names the tab Acesso', async () => {
    getPerson.mockResolvedValue(detail());

    open();

    expect(
      await screen.findByRole('link', { name: 'Acesso' }),
    ).toBeInTheDocument();
  });

  it('gives each section its own URL: Ministérios N by default, then Acesso', async () => {
    const user = userEvent.setup();
    getPerson.mockResolvedValue(detail());

    open();

    const tabs = await screen.findByRole('navigation', {
      name: m.person_tabs_label(),
    });
    const ministries = within(tabs).getByRole('link', {
      name: `${m.person_tab_ministries()} 1`,
    });
    const access = within(tabs).getByRole('link', {
      name: m.person_tab_access(),
    });
    expect(ministries).toHaveAttribute('href', '/app/people/mem-1');
    expect(ministries).toHaveAttribute('data-status', 'active');
    expect(access).toHaveAttribute('href', '/app/people/mem-1/access');
    await ministriesTable();

    await user.click(access);

    expect(
      await screen.findByRole('heading', { name: m.person_access_title() }),
    ).toBeVisible();
    expect(access).toHaveAttribute('data-status', 'active');
    expect(
      screen.queryByRole('grid', {
        name: m.person_ministries_list_label({ name: 'Ana Souza' }),
      }),
    ).toBeNull();
  });

  it('lists one row per Ministry: name, level, Role badges with archived ones, then the eye and the menu', async () => {
    getPerson.mockResolvedValue(
      detail({
        ministries: [
          { ...detail().ministries[0], canEditRoles: true },
          kidsVolunteer(),
        ],
      }),
    );

    open();

    const worship = await ministryRow('Worship');
    const cells = within(worship).getAllByRole('gridcell');
    expect(within(worship).getByRole('rowheader')).toHaveTextContent('Worship');
    expect(cells[0]).toHaveTextContent('Líder do ministério');
    expect(cells[1]).toHaveTextContent(
      `SingerDrummer · ${m.people_role_archived()}`,
    );
    const actions = cells.at(-1) as HTMLElement;
    const view = within(actions).getByRole('link', {
      name: m.person_ministry_view_label({ ministry: 'Worship' }),
    });
    expect(view).toHaveAttribute('href', '/app/ministries/m-worship/members');
    const menu = within(actions).getByRole('button', {
      name: m.person_ministry_actions_label({
        name: 'Ana Souza',
        ministry: 'Worship',
      }),
    });
    expect(
      view.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("offers in the menu only what the server allows, Remover last and destructive, and opens that page's dialogs", async () => {
    const user = userEvent.setup();
    getPerson.mockResolvedValue(detail({ ministries: [kidsVolunteer()] }));

    open();

    const kids = await ministryRow('Kids');
    await user.click(
      within(kids).getByRole('button', {
        name: m.person_ministry_actions_label({
          name: 'Ana Souza',
          ministry: 'Kids',
        }),
      }),
    );
    const items = await within(await screen.findByRole('menu')).findAllByRole(
      'menuitem',
    );
    expect(items.map((item) => item.textContent)).toEqual([
      m.people_edit_roles(),
      m.people_make_leader(),
      m.ministry_members_remove(),
    ]);
    expect(items[2]).toHaveAttribute('data-variant', 'destructive');

    await user.click(items[0] as HTMLElement);

    expect(
      await screen.findByRole('dialog', {
        name: m.people_edit_roles_title({
          name: 'Ana Souza',
          ministry: 'Kids',
        }),
      }),
    ).toBeVisible();
  });

  it('shows only the eye on a row the caller cannot change', async () => {
    getPerson.mockResolvedValue(detail());

    open();

    const worship = await ministryRow('Worship');
    expect(within(worship).queryByRole('button')).toBeNull();
  });

  it('shows the Access Roles on their tab, what comes by itself, and the action that gives one', async () => {
    getPerson.mockResolvedValue(detail());

    open('mem-1', '/access');

    const access = await screen.findByRole('grid', {
      name: m.person_access_list_label({ name: 'Ana Souza' }),
    });
    expect(
      within(access).getByRole('row', { name: m.person_access_church() }),
    ).toHaveTextContent(m.access_role_member());
    expect(
      within(access).getByRole('row', { name: 'Worship' }),
    ).toHaveTextContent(m.ministry_access_level_leader());
    expect(screen.getByText(m.person_access_note())).toBeVisible();
    expect(
      screen.getByRole('button', { name: m.person_access_give() }),
    ).toBeVisible();
  });

  it('lists Administrador, with the way to take it away, and shows no Ministries state for a Ministry-less admin', async () => {
    getPerson.mockResolvedValue(
      detail({
        ministries: [],
        churchAccess: {
          accessLevel: 'admin',
          isOwner: false,
          isSelf: false,
          canGiveRoles: true,
          roles: [{ role: 'admin', since: null, canTakeAway: true }],
          givableRoles: [],
          ownershipTransfer: { pending: null, start: null },
        },
      }),
    );

    const { unmount } = open();
    expect(
      await screen.findByText(m.people_detail_no_ministries()),
    ).toBeInTheDocument();
    unmount();

    open('mem-1', '/access');
    const access = await screen.findByRole('grid', {
      name: m.person_access_list_label({ name: 'Ana Souza' }),
    });
    expect(within(access).getByText(m.access_role_admin())).toBeVisible();
    expect(
      within(access).getByRole('button', {
        name: m.person_access_take({
          role: m.access_role_admin(),
          name: 'Ana Souza',
        }),
      }),
    ).toBeEnabled();
  });

  it('hides Church access and its tab for a leader and renders only the add action', async () => {
    getCallerCapabilities.mockResolvedValue(
      callerCapabilitiesFixture({ ledMinistries: 1 }),
    );
    getPerson.mockResolvedValue(detail({ churchAccess: undefined }));

    open();

    await ministryRow('Worship');
    expect(screen.queryByText(m.person_access_title())).toBeNull();
    expect(screen.queryByText(m.person_fact_access())).toBeNull();
    expect(
      screen.queryByRole('link', { name: m.person_tab_access() }),
    ).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(
      screen.getByRole('button', { name: m.people_add_to_ministry_open() }),
    ).toBeVisible();
  });

  it('gives a leader the Acesso tab on their own page, and no Acesso chip above it', async () => {
    getCallerCapabilities.mockResolvedValue(
      callerCapabilitiesFixture({ ledMinistries: 1 }),
    );
    getPerson.mockResolvedValue(
      detail({
        churchAccess: {
          accessLevel: 'member',
          isOwner: false,
          isSelf: true,
          canGiveRoles: false,
          roles: [],
          givableRoles: [],
          ownershipTransfer: { pending: null, start: null },
        },
      }),
    );

    open();

    await ministryRow('Worship');
    expect(
      screen.getByRole('link', { name: m.person_tab_access() }),
    ).toBeVisible();
    // The chip at the top is for who gives roles: a leader's own page keeps its two.
    expect(screen.queryByTestId('person-access-chip')).toBeNull();
    expect(screen.getByTestId('person-leads-chip')).toBeVisible();
  });

  it('sends a leader who opens the Acesso URL to Ministérios, since the server sends them no Church access', async () => {
    getCallerCapabilities.mockResolvedValue(
      callerCapabilitiesFixture({ ledMinistries: 1 }),
    );
    getPerson.mockResolvedValue(detail({ churchAccess: undefined }));

    const { router } = open('mem-1', '/access');

    await ministryRow('Worship');
    expect(router.state.location.pathname).toBe('/app/people/mem-1');
  });

  it('no longer offers an invitation into a Ministry', async () => {
    getPerson.mockResolvedValue(detail());
    open();

    await ministryRow('Worship');
    expect(
      screen.queryByRole('button', { name: 'Convidar para um Ministério' }),
    ).toBeNull();
    expect(mintMinistryInvitation).not.toHaveBeenCalled();
  });

  it('asks for the Ministry first, then the level and the Roles, and adds the person', async () => {
    getPerson.mockResolvedValue(detail());
    const user = userEvent.setup();
    open();

    await user.click(
      await screen.findByRole('button', {
        name: m.people_add_to_ministry_open(),
      }),
    );
    const dialog = await screen.findByRole('dialog');
    const ministry = within(dialog).getByRole('combobox', {
      name: m.people_add_to_ministry_ministry_label(),
    });
    expect(
      within(dialog).getByText(m.people_add_to_ministry_pick_ministry()),
    ).toBeVisible();
    expect(
      within(dialog).getByRole('radio', {
        name: m.ministry_access_level_volunteer(),
      }),
    ).toBeChecked();
    expect(
      within(dialog).getByRole('radio', {
        name: m.ministry_access_level_leader(),
      }),
    ).toBeVisible();
    const submit = within(dialog).getByRole('button', {
      name: m.ministry_add_member_submit(),
    });
    expect(submit).toBeDisabled();

    await user.click(ministry);
    await user.click(await screen.findByRole('option', { name: 'Kids' }));
    const singer = await within(dialog).findByRole('checkbox', {
      name: 'Singer',
    });
    expect(
      within(dialog).queryByText(m.people_add_to_ministry_pick_ministry()),
    ).toBeNull();
    expect(listMinistryRoles).toHaveBeenCalledWith('m-kids');
    expect(submit).toBeDisabled();
    expect(submit).toHaveAccessibleDescription(
      m.ministry_add_member_role_required(),
    );

    getPerson.mockResolvedValue(
      detail({
        addableMinistries: [],
        ministries: [
          ...detail().ministries,
          {
            membershipId: 'mm-2',
            ministryId: 'm-kids',
            ministryName: 'Kids',
            ministryAccessLevel: 'volunteer',
            isLastLeader: false,
            leaderSince: null,
            roles: [{ id: 'r-singer', name: 'Singer', archived: false }],
            canEditRoles: true,
            canEndMembership: true,
            canChangeMinistryAccess: true,
            canDropLeadership: false,
          },
        ],
      }),
    );
    await user.click(singer);
    await user.click(submit);

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(addMinistryMember).toHaveBeenCalledWith('m-kids', {
      memberId: 'mem-1',
      ministryAccessLevel: 'volunteer',
      roleIds: ['r-singer'],
    });
    expect(await ministryRow('Kids')).toHaveTextContent('Singer');
  });

  it('shows the Desfazer toast after adding someone else, and Desfazer takes the add back', async () => {
    getPerson.mockResolvedValue(detail());
    addMinistryMember.mockResolvedValue({
      memberId: 'mem-1',
      membershipId: 'mm-2',
      ministry: { id: 'm-kids', name: 'Kids' },
      ministryAccessLevel: 'volunteer',
      roles: [{ id: 'r-singer', name: 'Singer', archived: false }],
      notificationPending: true,
      undoWindow: {
        undoKey: '66666666-6666-4666-8666-666666666661',
        endsAt: new Date(Date.now() + 7000).toISOString(),
      },
    });
    undoMinistryMemberAdd.mockResolvedValue(null);
    const user = userEvent.setup();
    open();

    await user.click(
      await screen.findByRole('button', {
        name: m.people_add_to_ministry_open(),
      }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.click(
      within(dialog).getByRole('combobox', {
        name: m.people_add_to_ministry_ministry_label(),
      }),
    );
    await user.click(await screen.findByRole('option', { name: 'Kids' }));
    await user.click(
      await within(dialog).findByRole('checkbox', { name: 'Singer' }),
    );
    await user.click(
      within(dialog).getByRole('button', {
        name: m.ministry_add_member_submit(),
      }),
    );

    await waitFor(() => expect(toastSuccess).toHaveBeenCalledOnce());
    const [message, options] = toastSuccess.mock.calls[0] as [
      string,
      {
        description: ReactNode;
        action: { label: string; onClick: () => void };
      },
    ];
    expect(message).toBe(
      m.ministry_add_member_added({ name: 'Ana Souza', ministry: 'Kids' }),
    );
    expect(options.action.label).toBe(m.undo_toast_action());
    const notice = render(<>{options.description}</>);
    expect(notice.container).toHaveTextContent(
      m.undo_toast_notice_person_other({ names: 'Ana Souza', count: 7 }),
    );
    notice.unmount();
    getPerson.mockClear();

    await act(async () => options.action.onClick());

    expect(undoMinistryMemberAdd).toHaveBeenCalledExactlyOnceWith(
      'm-kids',
      'mm-2',
      { undoKey: '66666666-6666-4666-8666-666666666661' },
    );
    // The person page reads the person again, as after the add.
    await waitFor(() => expect(getPerson).toHaveBeenCalled());
  });

  it('shows the Desfazer toast after a self-add too, saying nobody gets a notice', async () => {
    getPerson.mockResolvedValue(
      detail({
        churchAccess: {
          accessLevel: 'admin',
          isOwner: false,
          isSelf: true,
          canGiveRoles: true,
          roles: [{ role: 'admin', since: null, canTakeAway: true }],
          givableRoles: [],
          ownershipTransfer: { pending: null, start: null },
        },
      }),
    );
    addMinistryMember.mockResolvedValue({
      memberId: 'mem-1',
      membershipId: 'mm-2',
      ministry: { id: 'm-kids', name: 'Kids' },
      ministryAccessLevel: 'leader',
      roles: [],
      notificationPending: false,
      undoWindow: {
        undoKey: '66666666-6666-4666-8666-666666666661',
        endsAt: new Date(Date.now() + 7000).toISOString(),
      },
    });
    undoMinistryMemberAdd.mockResolvedValue(null);
    const user = userEvent.setup();
    open();

    await user.click(
      await screen.findByRole('button', {
        name: m.people_add_to_ministry_open(),
      }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.click(
      within(dialog).getByRole('combobox', {
        name: m.people_add_to_ministry_ministry_label(),
      }),
    );
    await user.click(await screen.findByRole('option', { name: 'Kids' }));
    await user.click(
      within(dialog).getByRole('radio', {
        name: m.ministry_access_level_leader(),
      }),
    );
    await user.click(
      within(dialog).getByRole('button', {
        name: m.ministry_add_member_submit(),
      }),
    );

    await waitFor(() => expect(toastSuccess).toHaveBeenCalledOnce());
    const [message, options] = toastSuccess.mock.calls[0] as [
      string,
      {
        description: ReactNode;
        action: { label: string; onClick: () => void };
      },
    ];
    expect(message).toBe(
      m.ministry_add_member_added_self({ ministry: 'Kids' }),
    );
    expect(options.action.label).toBe(m.undo_toast_action());
    const notice = render(<>{options.description}</>);
    expect(notice.container.textContent).toBe(m.undo_toast_no_notice());
    notice.unmount();

    await act(async () => options.action.onClick());

    expect(undoMinistryMemberAdd).toHaveBeenCalledExactlyOnceWith(
      'm-kids',
      'mm-2',
      { undoKey: '66666666-6666-4666-8666-666666666661' },
    );
  });

  it('lets a leader add only as a volunteer', async () => {
    getCallerCapabilities.mockResolvedValue(
      callerCapabilitiesFixture({ ledMinistries: 1 }),
    );
    getPerson.mockResolvedValue(detail({ churchAccess: undefined }));
    const user = userEvent.setup();
    open();

    await user.click(
      await screen.findByRole('button', {
        name: m.people_add_to_ministry_open(),
      }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByRole('radio')).toBeNull();
    expect(
      within(dialog).getByText(m.ministry_add_member_as_volunteer()),
    ).toBeVisible();
  });

  it('says the person is already in every Ministry the caller could add them to', async () => {
    getPerson.mockResolvedValue(detail({ addableMinistries: [] }));
    open();

    expect(
      await screen.findByText(m.people_add_to_ministry_in_all()),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: m.people_add_to_ministry_open() }),
    ).toBeNull();
  });

  it('says nothing about adding when the Church has no Ministry the person could join or holds', async () => {
    getPerson.mockResolvedValue(
      detail({ addableMinistries: [], ministries: [] }),
    );
    open();

    expect(
      await screen.findByText(m.people_detail_no_ministries()),
    ).toBeVisible();
    expect(screen.queryByText(m.people_add_to_ministry_in_all())).toBeNull();
  });

  it('never says the picked Ministry has no Roles while its Roles load', async () => {
    getPerson.mockResolvedValue(detail());
    listMinistryRoles.mockReturnValue(new Promise(() => undefined));
    const user = userEvent.setup();
    open();

    await user.click(
      await screen.findByRole('button', {
        name: m.people_add_to_ministry_open(),
      }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.click(
      within(dialog).getByRole('combobox', {
        name: m.people_add_to_ministry_ministry_label(),
      }),
    );
    await user.click(await screen.findByRole('option', { name: 'Kids' }));
    await waitFor(() =>
      expect(listMinistryRoles).toHaveBeenCalledWith('m-kids'),
    );
    expect(
      within(dialog).queryByText(m.ministry_add_member_no_roles()),
    ).toBeNull();
  });

  it('explains that someone volunteering in another Church cannot be added here', async () => {
    getPerson.mockResolvedValue(detail({ volunteersInAnotherChurch: true }));
    open();

    expect(
      await screen.findByText(m.people_add_to_ministry_elsewhere()),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: m.people_add_to_ministry_open() }),
    ).toBeNull();
  });

  it('names the member in the breadcrumb on direct entry', async () => {
    getPerson.mockResolvedValue(detail());

    open();

    await screen.findByRole('heading', { name: 'Ana Souza' });
    expect(await screen.findByText(/"label":"Ana Souza"/)).toBeInTheDocument();
    expect(screen.getByTestId('breadcrumb-overrides')).toHaveTextContent(
      '"segment":"mem-1"',
    );
  });

  it.each([
    [404, 'Pessoa não encontrada'],
    [403, 'Sem acesso'],
  ])('shows a %s as a titled panel with a way back, and no name in the breadcrumb', async (status, title) => {
    getPerson.mockRejectedValue(refusal(status));

    open();

    expect(
      await screen.findByRole('heading', { name: title, level: 1 }),
    ).toHaveFocus();
    expect(screen.getByTestId('breadcrumb-overrides')).toHaveTextContent(
      '"label":null',
    );
    expect(
      screen.getByRole('link', { name: m.people_detail_back() }),
    ).toHaveAttribute('href', '/app/people');
  });

  it('gives a Volunteer no-access and no member content', async () => {
    getCallerCapabilities.mockResolvedValue(callerCapabilitiesFixture({}));

    open();

    expect(await screen.findByText(m.shell_no_access())).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Ana Souza' })).toBeNull();
  });

  it('offers a retry after an unexpected failure', async () => {
    const user = userEvent.setup();
    getPerson.mockRejectedValue(new Error('boom'));

    open();

    expect(
      await screen.findByText(m.people_detail_load_failed()),
    ).toBeInTheDocument();
    getPerson.mockResolvedValue(detail());
    await user.click(
      screen.getByRole('button', { name: m.invitations_retry() }),
    );
    expect(await ministryRow('Worship')).toBeVisible();
  });

  it('opens from a directory row to the member detail', async () => {
    const user = userEvent.setup();
    listPeople.mockResolvedValue({
      items: [
        {
          id: 'mem-9',
          name: 'Bia Lima',
          email: 'bia@example.com',
          isAdmin: false,
          ministries: [],
        },
      ],
      options: { ministries: [] },
    });
    getPerson.mockResolvedValue(detail({ id: 'mem-9', name: 'Bia Lima' }));

    renderRoute({ initialPath: '/app/people', churchTimezone: 'UTC' });
    const list = await screen.findByRole('list', {
      name: m.people_list_label(),
    });
    await user.click(
      within(list).getByRole('link', {
        name: m.people_view_label({ name: 'Bia Lima' }),
      }),
    );

    expect(
      await screen.findByRole('heading', { name: 'Bia Lima', level: 1 }),
    ).toBeInTheDocument();
    expect(getPerson).toHaveBeenCalledWith('mem-9');
  });

  it('names the Ministry Access Level on each card, never a bare Leader', async () => {
    getPerson.mockResolvedValue(
      detail({
        ministries: [
          detail().ministries[0],
          {
            ...detail().ministries[0],
            membershipId: 'mm-kids',
            ministryId: 'm-kids',
            ministryName: 'Kids',
            ministryAccessLevel: 'volunteer',
          },
        ],
      }),
    );

    open();

    const worship = await ministryRow('Worship');
    const kids = await ministryRow('Kids');
    expect(within(worship).getByText('Líder do ministério')).toBeVisible();
    expect(within(kids).getByText('Voluntário')).toBeVisible();
    expect(screen.queryByText('Líder')).toBeNull();
  });

  it('names the Ministry Access Level in English', async () => {
    overwriteGetLocale(() => 'en');
    getPerson.mockResolvedValue(detail());

    open();

    const worship = within(
      await screen.findByRole('grid', {
        name: m.person_ministries_list_label({ name: 'Ana Souza' }),
      }),
    ).getByRole('row', { name: /Worship/ });
    expect(within(worship).getByText('Ministry leader')).toBeVisible();
  });

  it('renders in English', async () => {
    overwriteGetLocale(() => 'en');
    getPerson.mockResolvedValue(detail({ ministries: [] }));

    open();

    expect(
      await screen.findByText('Not serving in any Ministry you can see.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Access' })).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Add to a ministry' }),
    ).toBeVisible();
  });
});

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
    canChangeChurchAccess: true,
    addableMinistries: [
      { id: 'm-kids', name: 'Kids' },
      { id: 'm-youth', name: 'Youth' },
    ],
    volunteersInAnotherChurch: false,
    churchAccess: { accessLevel: 'member', isLastAdmin: false, isSelf: false },
    ministries: [
      {
        membershipId: 'mm-1',
        ministryId: 'm-worship',
        ministryName: 'Worship',
        ministryAccessLevel: 'leader',
        roles: [
          { id: 'r1', name: 'Singer', archived: false },
          { id: 'r2', name: 'Drummer', archived: true },
        ],
        canEditRoles: false,
        canEndMembership: false,
        canChangeMinistryAccess: false,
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
    ministries: [
      { id: 'm-worship', name: 'Worship', defaultDirection: 'forward' },
    ],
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

const open = (id = 'mem-1') =>
  renderRoute({ initialPath: `/app/people/${id}`, churchTimezone: 'UTC' });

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

  it('shows an admin the Ministry cards with levels, Roles, archived Roles and Church access', async () => {
    getPerson.mockResolvedValue(detail());

    open();

    expect(
      await screen.findByRole('heading', { name: 'Ana Souza', level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByText('ana@example.com')).toBeInTheDocument();
    const card = screen.getByRole('heading', { name: 'Worship' }).closest('li');
    expect(
      within(card as HTMLElement).getByText('Líder do ministério'),
    ).toBeVisible();
    expect(card).toHaveTextContent('Singer');
    expect(card).toHaveTextContent(`Drummer · ${m.people_role_archived()}`);
    expect(
      screen.getByRole('heading', { name: m.people_church_access() }),
    ).toBeInTheDocument();
    expect(screen.getByText(m.people_church_access_member())).toBeVisible();
    expect(getPerson).toHaveBeenCalledWith('mem-1');
  });

  it('flags the last admin and shows no Ministries state for a Ministry-less member', async () => {
    getPerson.mockResolvedValue(
      detail({
        ministries: [],
        churchAccess: {
          accessLevel: 'admin',
          isLastAdmin: true,
          isSelf: false,
        },
      }),
    );

    open();

    expect(
      await screen.findByText(m.people_detail_no_ministries()),
    ).toBeInTheDocument();
    expect(screen.getByText(m.people_church_access_admin())).toBeVisible();
    expect(screen.getByText(m.people_last_admin_note())).toBeVisible();
  });

  it('hides the Church access section for a leader and renders only the add action', async () => {
    getCallerCapabilities.mockResolvedValue(
      callerCapabilitiesFixture({ ledMinistries: 1 }),
    );
    getPerson.mockResolvedValue(
      detail({ churchAccess: undefined, canChangeChurchAccess: false }),
    );

    open();

    await screen.findByRole('heading', { name: 'Worship' });
    expect(screen.queryByText(m.people_church_access())).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(
      screen.getByRole('button', { name: m.people_add_to_ministry_open() }),
    ).toBeVisible();
  });

  it('no longer offers an invitation into a Ministry', async () => {
    getPerson.mockResolvedValue(detail());
    open();

    await screen.findByRole('heading', { name: 'Worship' });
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
            roles: [{ id: 'r-singer', name: 'Singer', archived: false }],
            canEditRoles: true,
            canEndMembership: true,
            canChangeMinistryAccess: true,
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
    const card = (await screen.findByRole('heading', { name: 'Kids' })).closest(
      'li',
    );
    expect(card).toHaveTextContent('Singer');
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
          isLastAdmin: false,
          isSelf: true,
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
    getPerson.mockResolvedValue(
      detail({ churchAccess: undefined, canChangeChurchAccess: false }),
    );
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
    [404, m.people_detail_not_found()],
    [403, m.shell_no_access()],
  ])('shows a %s as a refusal with no name in the breadcrumb', async (status, text) => {
    getPerson.mockRejectedValue(refusal(status));

    open();

    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.getByTestId('breadcrumb-overrides')).toHaveTextContent(
      '"label":null',
    );
    expect(
      screen.getByRole('link', { name: m.people_detail_back() }),
    ).toBeInTheDocument();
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
    expect(
      await screen.findByRole('heading', { name: 'Worship' }),
    ).toBeVisible();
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

    const worship = (
      await screen.findByRole('heading', { name: 'Worship' })
    ).closest('li') as HTMLElement;
    const kids = screen
      .getByRole('heading', { name: 'Kids' })
      .closest('li') as HTMLElement;
    expect(within(worship).getByText('Líder do ministério')).toBeVisible();
    expect(within(kids).getByText('Voluntário')).toBeVisible();
    expect(screen.queryByText('Líder')).toBeNull();
  });

  it('names the Ministry Access Level in English', async () => {
    overwriteGetLocale(() => 'en');
    getPerson.mockResolvedValue(detail());

    open();

    const worship = (
      await screen.findByRole('heading', { name: 'Worship' })
    ).closest('li') as HTMLElement;
    expect(within(worship).getByText('Ministry leader')).toBeVisible();
  });

  it('renders in English', async () => {
    overwriteGetLocale(() => 'en');
    getPerson.mockResolvedValue(detail({ ministries: [] }));

    open();

    expect(
      await screen.findByText('Not serving in any Ministry you can see.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Church access')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Add to a ministry' }),
    ).toBeVisible();
  });
});

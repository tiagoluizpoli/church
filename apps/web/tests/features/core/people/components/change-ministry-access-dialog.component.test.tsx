import { m } from '@church/i18n/messages';
import { overwriteGetLocale } from '@church/i18n/runtime';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  GetMinistrySchedule200,
  GetPerson200,
  GetPerson200MinistriesItem,
} from '@/infrastructure/api/churchAPI.schemas';
import {
  openPersonMinistryMenu,
  pickPersonMinistryAction,
} from '@/tests/features/core/people/components/person-ministry-menu';
import { callerCapabilitiesFixture } from '@/tests/setup/caller-capabilities';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { renderRoute } from '@/tests/setup/render-route';
import {
  SCHEDULING_ACCESS_READS,
  seedSchedulingAccessReads,
} from '@/tests/setup/scheduling-access-reads';

const getCallerCapabilities = vi.fn();
const getPerson = vi.fn();
const listMinistryRoles = vi.fn();
const changeMinistryAccess = vi.fn();
const getMinistrySchedule = vi.fn();
const toastSuccess = vi.fn();
const toastError = vi.fn();

vi.mock('@/utils/api-instances', async () => ({
  peopleApi: {
    getPerson: (...args: unknown[]) => getPerson(...args),
    listPeople: vi.fn(),
    changeMinistryAccess: (...args: unknown[]) => changeMinistryAccess(...args),
  },
  adminApi: {
    listMinistries: vi.fn().mockResolvedValue({ ministries: [] }),
    listMinistryRoles: (...args: unknown[]) => listMinistryRoles(...args),
  },
  volunteerApi: {
    getMinistrySchedule: (...args: unknown[]) => getMinistrySchedule(...args),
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

vi.mock('sonner', () => ({
  toast: {
    success: (...args: unknown[]) => toastSuccess(...args),
    error: (...args: unknown[]) => toastError(...args),
  },
}));

function card(
  overrides: Partial<GetPerson200MinistriesItem> = {},
): GetPerson200MinistriesItem {
  return {
    membershipId: 'mm-1',
    ministryId: 'm-worship',
    ministryName: 'Worship',
    ministryAccessLevel: 'volunteer',
    isLastLeader: false,
    roles: [{ id: 'r-singer', name: 'Singer', archived: false }],
    canEditRoles: false,
    canChangeMinistryAccess: true,
    canDropLeadership: false,
    canEndMembership: false,
    ...overrides,
  };
}

function detail(ministries = [card()], isSelf = false): GetPerson200 {
  return {
    id: 'mem-1',
    name: 'Ana Souza',
    email: 'ana@example.com',
    addableMinistries: [],
    volunteersInAnotherChurch: false,
    churchAccess: {
      accessLevel: 'member',
      isOwner: false,
      isSelf,
      canGiveRoles: true,
      roles: [],
      givableRoles: [],
      ownershipTransfer: { pending: null, start: null },
    },
    ministries,
  };
}

function refusal(status: number, data: unknown) {
  return new AxiosError('refused', String(status), undefined, undefined, {
    status,
    data,
  } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  getCallerCapabilities.mockResolvedValue(
    callerCapabilitiesFixture({ isChurchAdmin: true }),
  );
  listMinistryRoles.mockResolvedValue({
    roles: [
      { id: 'r-singer', name: 'Singer' },
      { id: 'r-guitar', name: 'Guitar' },
    ],
  });
  getPerson.mockResolvedValue(detail());
});

afterEach(() => overwriteGetLocale(() => 'pt-BR'));

const names = { name: 'Ana Souza', ministry: 'Worship' };
const open = () =>
  renderRoute({
    initialPath: '/app/people/mem-1',
    churchTimezone: 'America/Sao_Paulo',
  });

async function openDialog(kind: 'leader' | 'volunteer') {
  const user = userEvent.setup();
  const { queryClient, router } = open();
  await pickPersonMinistryAction({
    user,
    ministry: 'Worship',
    action:
      kind === 'leader' ? m.people_make_leader() : m.people_make_volunteer(),
  });
  const dialog = await screen.findByRole('dialog');
  return { user, dialog, queryClient, router };
}

function ministrySchedule(ministryName: string): GetMinistrySchedule200 {
  return {
    ministryId: 'm-worship',
    ministryName,
    cycleId: 'c-1',
    cycleName: 'Outubro 2026',
    published: true,
    counts: { yourShifts: 0, events: 0, openPlaces: 0, people: 0 },
    options: { dates: [], sectors: [] },
    events: [],
  };
}

const demoted = (roles: GetPerson200MinistriesItem['roles']) =>
  detail([card({ ministryAccessLevel: 'leader', roles })]);

describe('Make leader / Make volunteer', () => {
  it('offers the control only where the gatekeeper hint allows, matching the current level', async () => {
    getPerson.mockResolvedValue(
      detail([
        card(),
        card({
          membershipId: 'mm-2',
          ministryId: 'm-kids',
          ministryName: 'Kids',
          ministryAccessLevel: 'leader',
        }),
        card({
          membershipId: 'mm-3',
          ministryId: 'm-av',
          ministryName: 'AV',
          canChangeMinistryAccess: false,
        }),
      ]),
    );
    const user = userEvent.setup();
    open();

    expect(await openPersonMinistryMenu({ user, ministry: 'Worship' })).toEqual(
      [m.people_make_leader()],
    );
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(await openPersonMinistryMenu({ user, ministry: 'Kids' })).toEqual([
      m.people_make_volunteer(),
    ]);
    // AV allows nothing, so its row has no menu at all.
    expect(screen.getAllByRole('row', { name: /AV/ })).toHaveLength(1);
    expect(
      screen.queryByRole('button', {
        name: m.person_ministry_actions_label({
          name: 'Ana Souza',
          ministry: 'AV',
        }),
      }),
    ).not.toBeInTheDocument();
  });

  it('asks a caller making themself leader without naming them', async () => {
    getPerson.mockResolvedValue(detail([card()], true));
    const { dialog } = await openDialog('leader');

    expect(
      within(dialog).getByText(m.people_make_leader_own_title(names)),
    ).toBeVisible();
  });

  it('confirms naming the Person and Ministry, shows pending, then refreshes reads and capabilities', async () => {
    let resolve: (value: unknown) => void = () => undefined;
    changeMinistryAccess.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const { user, dialog } = await openDialog('leader');
    expect(
      within(dialog).getByText(m.people_make_leader_title(names)),
    ).toBeVisible();
    const readsBefore = getPerson.mock.calls.length;
    const capsBefore = getCallerCapabilities.mock.calls.length;

    await user.click(
      within(dialog).getByRole('button', { name: m.people_make_leader() }),
    );

    expect(
      within(dialog).getByRole('button', { name: m.people_access_saving() }),
    ).toBeDisabled();
    expect(changeMinistryAccess).toHaveBeenCalledWith('mem-1', 'mm-1', {
      accessLevel: 'leader',
    });
    resolve({ changed: true });
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(toastSuccess).toHaveBeenCalledWith(
      m.people_made_leader_toast(names),
    );
    await waitFor(() => {
      expect(getPerson.mock.calls.length).toBeGreaterThan(readsBefore);
      expect(getCallerCapabilities.mock.calls.length).toBeGreaterThan(
        capsBefore,
      );
    });
  });

  it('refreshes the Assign board, Ministry schedule and availability reads after a change', async () => {
    changeMinistryAccess.mockResolvedValue({ changed: true });
    const { user, dialog, queryClient } = await openDialog('leader');
    seedSchedulingAccessReads(queryClient);

    await user.click(
      within(dialog).getByRole('button', { name: m.people_make_leader() }),
    );

    await waitFor(() => {
      for (const queryKey of SCHEDULING_ACCESS_READS) {
        expect(
          queryClient.getQueryState(queryKey)?.isInvalidated,
          String(queryKey),
        ).toBe(true);
      }
    });
  });

  it('makes no call on cancel', async () => {
    const { user, dialog } = await openDialog('leader');
    await user.click(
      within(dialog).getByRole('button', { name: m.people_access_cancel() }),
    );
    expect(changeMinistryAccess).not.toHaveBeenCalled();
  });

  it('warns that the Ministry will have no leader only when demoting its last leader', async () => {
    const roles = [{ id: 'r-singer', name: 'Singer', archived: false }];
    getPerson.mockResolvedValue(
      detail([
        card({ ministryAccessLevel: 'leader', isLastLeader: true, roles }),
      ]),
    );
    const last = await openDialog('volunteer');
    expect(
      within(last.dialog).getByText(
        m.people_last_leader_warning({ ministry: 'Worship' }),
      ),
    ).toBeVisible();
  });

  it('shows no leaderless warning when another leader stays', async () => {
    getPerson.mockResolvedValue(
      demoted([{ id: 'r-singer', name: 'Singer', archived: false }]),
    );
    const { dialog } = await openDialog('volunteer');
    expect(
      within(dialog).queryByText(
        m.people_last_leader_warning({ ministry: 'Worship' }),
      ),
    ).not.toBeInTheDocument();
  });

  it('demotes without asking for Roles when an active Role is held', async () => {
    getPerson.mockResolvedValue(
      demoted([{ id: 'r-singer', name: 'Singer', archived: false }]),
    );
    changeMinistryAccess.mockResolvedValue({ changed: true });
    const { user, dialog } = await openDialog('volunteer');

    expect(within(dialog).queryByRole('checkbox')).not.toBeInTheDocument();
    await user.click(
      within(dialog).getByRole('button', { name: m.people_make_volunteer() }),
    );

    expect(changeMinistryAccess).toHaveBeenCalledWith('mem-1', 'mm-1', {
      accessLevel: 'volunteer',
    });
  });

  it('asks for an active Role in the same dialog and sends the complete set', async () => {
    getPerson.mockResolvedValue(
      demoted([{ id: 'r-keys', name: 'Keys', archived: true }]),
    );
    changeMinistryAccess.mockResolvedValue({ changed: true });
    const { user, dialog } = await openDialog('volunteer');
    await within(dialog).findByRole('checkbox', { name: 'Guitar' });

    await user.click(
      within(dialog).getByRole('button', { name: m.people_make_volunteer() }),
    );
    expect(
      within(dialog).getByText(m.error_ministry_role_required()),
    ).toBeVisible();
    expect(changeMinistryAccess).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('checkbox', { name: 'Guitar' }));
    await user.click(
      within(dialog).getByRole('button', { name: m.people_make_volunteer() }),
    );
    expect(changeMinistryAccess).toHaveBeenCalledWith('mem-1', 'mm-1', {
      accessLevel: 'volunteer',
      roleIds: ['r-keys', 'r-guitar'],
    });
  });

  it('keeps the dialog and the blocker list on an Assignment refusal, then retries', async () => {
    getPerson.mockResolvedValue(
      demoted([{ id: 'r-singer', name: 'Singer', archived: false }]),
    );
    changeMinistryAccess.mockRejectedValueOnce(
      refusal(409, {
        error: 'UPCOMING_ASSIGNMENTS',
        message: 'blocked',
        assignments: [
          {
            assignmentId: 'a1',
            eventId: 'e1',
            eventTitle: 'Culto',
            eventTimeBlockId: 'b1',
            shiftId: 's1',
            shiftStart: '2026-11-15T13:00:00.000Z',
            shiftEnd: '2026-11-15T15:00:00.000Z',
            roleId: 'r-singer',
            roleName: 'Singer',
            sectorId: 'sec1',
            sectorName: 'Stage',
            ministryId: 'm-worship',
            cycleId: 'c1',
          },
        ],
      }),
    );
    changeMinistryAccess.mockResolvedValueOnce({ changed: true });
    const { user, dialog } = await openDialog('volunteer');
    const submit = () =>
      user.click(
        within(dialog).getByRole('button', { name: m.people_make_volunteer() }),
      );

    await submit();

    const alert = await within(dialog).findByRole('alert');
    expect(within(alert).getByText(/Culto/)).toBeVisible();
    expect(
      within(alert).getByRole('link', {
        name: new RegExp(m.people_roles_blocker_link()),
      }),
    ).toHaveAttribute('href', '/app/schedules/m-worship/c1/assign');
    expect(dialog).toBeVisible();

    await submit();
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(changeMinistryAccess).toHaveBeenCalledTimes(2);
  });

  it('shows a failure in place and keeps the dialog open for retry', async () => {
    changeMinistryAccess.mockRejectedValue(refusal(500, {}));
    const { user, dialog } = await openDialog('leader');

    await user.click(
      within(dialog).getByRole('button', { name: m.people_make_leader() }),
    );

    expect(
      await within(dialog).findByText(m.people_ministry_access_failed()),
    ).toBeVisible();
    expect(
      within(dialog).getByRole('button', { name: m.people_make_leader() }),
    ).toBeEnabled();
  });

  it('closes and refreshes when the card turns out stale', async () => {
    changeMinistryAccess.mockRejectedValue(
      refusal(404, { error: 'NOT_FOUND', message: 'x' }),
    );
    const { user, dialog } = await openDialog('leader');
    const readsBefore = getPerson.mock.calls.length;

    await user.click(
      within(dialog).getByRole('button', { name: m.people_make_leader() }),
    );

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(toastError).toHaveBeenCalledWith(m.people_detail_not_found());
    await waitFor(() =>
      expect(getPerson.mock.calls.length).toBeGreaterThan(readsBefore),
    );
  });

  it('resets capabilities and the member after the caller demotes themself', async () => {
    getPerson.mockResolvedValue(
      detail(
        [
          card({
            ministryAccessLevel: 'leader',
            roles: [{ id: 'r-singer', name: 'Singer', archived: false }],
          }),
        ],
        true,
      ),
    );
    changeMinistryAccess.mockResolvedValue({ changed: true });
    const { user, dialog, queryClient } = await openDialog('volunteer');
    expect(
      within(dialog).getByText(m.people_make_volunteer_own_title(names)),
    ).toBeVisible();
    const capsBefore = getCallerCapabilities.mock.calls.length;
    seedSchedulingAccessReads(queryClient);

    await user.click(
      within(dialog).getByRole('button', { name: m.people_make_volunteer() }),
    );

    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith(
        m.people_made_own_volunteer_toast(names),
      ),
    );
    await waitFor(() =>
      expect(getCallerCapabilities.mock.calls.length).toBeGreaterThan(
        capsBefore,
      ),
    );
    // Privileged scheduling and availability projections are dropped, not merely marked stale.
    for (const queryKey of SCHEDULING_ACCESS_READS) {
      expect(queryClient.getQueryData(queryKey), String(queryKey)).toBe(
        undefined,
      );
    }
  });

  it('opens a page the person may still see with its new content only, after they give up their own leadership', async () => {
    const names = { ministry: 'Worship' };
    getPerson.mockResolvedValue(
      detail([card({ ministryAccessLevel: 'leader' })], true),
    );
    changeMinistryAccess.mockResolvedValue({ changed: true });
    const { user, dialog, queryClient, router } = await openDialog('volunteer');
    // What an earlier visit left: the cached read, and the copy on the device.
    const before = ministrySchedule('Before');
    queryClient.setQueryData(
      ['my-ministry-schedule', 'm-worship', 'c-1'],
      before,
    );
    const stored = 'my-schedule:u1:church-1:ministry-schedule:m-worship:c-1';
    window.localStorage.setItem(stored, JSON.stringify(before));
    getCallerCapabilities.mockResolvedValue(
      callerCapabilitiesFixture({ hasVolunteerMembership: true }),
    );
    let answer: (schedule: GetMinistrySchedule200) => void = () => {};
    getMinistrySchedule.mockReturnValue(
      new Promise<GetMinistrySchedule200>((resolve) => {
        answer = resolve;
      }),
    );

    await user.click(
      within(dialog).getByRole('button', { name: m.people_make_volunteer() }),
    );
    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith(
        m.people_made_own_volunteer_toast(names),
      ),
    );
    await waitFor(() => expect(router.state.status).toBe('idle'));
    await act(() => router.history.push('/app/my-schedule/m-worship/c-1'));

    await waitFor(() => expect(getMinistrySchedule).toHaveBeenCalled());
    expect(screen.queryByText(/Before/)).toBeNull();
    await act(async () => answer(ministrySchedule('After')));
    expect((await screen.findAllByText(/After/))[0]).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('names the current and the new level when promoting', async () => {
    getPerson.mockResolvedValue(detail([card()]));
    const { dialog } = await openDialog('leader');

    expect(
      within(dialog).getByText('De Voluntário para Líder do ministério'),
    ).toBeVisible();
  });

  it('names the current and the new level when demoting', async () => {
    getPerson.mockResolvedValue(
      demoted([{ id: 'r1', name: 'Singer', archived: false }]),
    );
    const { dialog } = await openDialog('volunteer');

    expect(
      within(dialog).getByText('De Líder do ministério para Voluntário'),
    ).toBeVisible();
  });

  it('names both levels in English', async () => {
    overwriteGetLocale(() => 'en');
    getPerson.mockResolvedValue(detail([card()]));
    const { dialog } = await openDialog('leader');

    expect(
      within(dialog).getByText('From Volunteer to Ministry leader'),
    ).toBeVisible();
  });

  it('speaks English when the locale is English', async () => {
    overwriteGetLocale(() => 'en');
    getPerson.mockResolvedValue(demoted([]));
    const { dialog } = await openDialog('volunteer');

    expect(dialog).toHaveTextContent('Make Ana Souza a volunteer in Worship?');
    expect(dialog).toHaveTextContent(
      'A volunteer needs at least one Role. Choose the Roles Ana Souza will serve in Worship.',
    );
    expect(
      within(dialog).getByRole('button', { name: 'Make volunteer' }),
    ).toBeVisible();
  });
});

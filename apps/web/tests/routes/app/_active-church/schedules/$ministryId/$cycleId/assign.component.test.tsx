import { m } from '@church/i18n/messages';
import { focusManager } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type AxiosResponse } from 'axios';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from 'vitest';
import * as cellParts from '@/features/scheduling/components/builder/board/cycle-builder-cell-parts';
import * as assignmentIndex from '@/features/scheduling/utils/builder/cycle-builder-assignment-index.utils';
import * as fitUtils from '@/features/scheduling/utils/builder/cycle-builder-fit.utils';
import { startsIn } from '@/features/scheduling/volunteers/lib/assignment-day-label';
import { XL_MEDIA_QUERY } from '@/hooks/use-media-query';
import {
  formatInstantOf,
  formatInstantRangeOf,
} from '@/shared/utils/church-time';
import { SCHEDULE } from '@/tests/features/scheduling/components/prepare/preparation-block.fixtures';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { pickCalendarDate } from '@/tests/setup/date-picker';
import { waitForDialogFocus } from '@/tests/setup/dialog';
import { renderRoute } from '@/tests/setup/render-route';

// A leader who may change everything; the locked and past boards are their own tests.
vi.mock('@/features/scheduling/hooks/use-board-access', () => ({
  useBoardAccess: () => ({
    changesSchedule: true,
    changesAvailability: true,
    resolvesSwaps: true,
  }),
}));

const getCycleBuilderData = vi.fn();
const listMinistrySwapRequests = vi.fn();
const getMinistrySwapRequest = vi.fn();
const getSchedule = vi.fn();
const getCycleAvailabilityStatus = vi.fn();
const getCycleParticipation = vi.fn();
const toastError = vi.fn();
const toastSuccess = vi.fn();
const toastWarning = vi.fn();
const publishCycle = vi.fn();
const remindSchedule = vi.fn();
const sendScheduleUpdates = vi.fn();
const setAvailabilityDeadline = vi.fn();
const keepSwapRequest = vi.fn();
const undoSwapRequest = vi.fn();
const coverSwapRequest = vi.fn();
const toastDismiss = vi.fn();
const markSwapRequest = vi.fn();
const unmarkSwapRequest = vi.fn();
const getSession = vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } } });

vi.mock('@/utils/api-instances', async () => ({
  adminApi: {
    getCycleBuilderData: (...args: unknown[]) => getCycleBuilderData(...args),
    listMinistrySwapRequests: (...args: unknown[]) =>
      listMinistrySwapRequests(...args),
    getMinistrySwapRequest: (...args: unknown[]) =>
      getMinistrySwapRequest(...args),
    getSchedule: (...args: unknown[]) => getSchedule(...args),
    getCycleAvailabilityStatus: (...args: unknown[]) =>
      getCycleAvailabilityStatus(...args),
    publishCycle: (...args: unknown[]) => publishCycle(...args),
    getCycleParticipation: (...args: unknown[]) =>
      getCycleParticipation(...args),
    remindSchedule: (...args: unknown[]) => remindSchedule(...args),
    sendScheduleUpdates: (...args: unknown[]) => sendScheduleUpdates(...args),
    setAvailabilityDeadline: (...args: unknown[]) =>
      setAvailabilityDeadline(...args),
    keepSwapRequest: (...args: unknown[]) => keepSwapRequest(...args),
    undoSwapRequest: (...args: unknown[]) => undoSwapRequest(...args),
    coverSwapRequest: (...args: unknown[]) => coverSwapRequest(...args),
    markSwapRequest: (...args: unknown[]) => markSwapRequest(...args),
    unmarkSwapRequest: (...args: unknown[]) => unmarkSwapRequest(...args),
    // Read by the Exportar button on the board.
    getEventGroups: async () => ({ groups: [] }),
    listMinistryRoles: async () => ({ roles: [] }),
  },
  activeChurchApi: (await import('@/tests/setup/active-church'))
    .activeChurchApiMock,
}));

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    useSession: () => ({ data: null, isPending: false }),
    getSession: (...args: unknown[]) => getSession(...args),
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
    error: (...args: unknown[]) => toastError(...args),
    success: (...args: unknown[]) => toastSuccess(...args),
    warning: (...args: unknown[]) => toastWarning(...args),
    dismiss: (...args: unknown[]) => toastDismiss(...args),
  },
}));

vi.mock('@/components/ui/sonner', () => ({
  Toaster: () => null,
}));

const notFound = () =>
  new AxiosError('Not found', undefined, undefined, undefined, {
    status: 404,
  } as AxiosResponse);

const swapRequest = {
  id: 'request-1',
  assignmentId: 'assignment-1',
  volunteerName: 'Grace Hopper',
  eventTitle: 'Sunday Gathering',
  roleName: 'Greeter',
  sectorName: 'Main',
  startsAt: '2030-08-02T09:00:00.000Z',
  endsAt: '2030-08-02T11:00:00.000Z',
  raisedAt: '2030-08-01T10:00:00.000Z',
  status: 'open',
};

beforeEach(() => {
  // The row of dates opens hidden; these tests are about it shown.
  window.localStorage.setItem(
    'schedule-board:date-row:v1',
    JSON.stringify({ hidden: false, mode: 'event_dates' }),
  );
  vi.clearAllMocks();
  listMinistrySwapRequests.mockResolvedValue({ schedules: [] });
  getMinistrySwapRequest.mockRejectedValue(notFound());
  getSchedule.mockResolvedValue(SCHEDULE);
  getCycleAvailabilityStatus.mockResolvedValue(answersRead({ asked: 0 }));
  getCycleParticipation.mockResolvedValue(participationRead({ available: 0 }));
  getSession.mockResolvedValue({ data: { user: { id: 'u1' } } });
  getCycleBuilderData.mockResolvedValue({
    cycle: {
      id: 'cycle-1',
      name: 'August 2026',
      startDate: '2026-07-10',
      endDate: '2026-07-12',
    },
    volunteers: [],
    roles: [],
    events: [],
  });
});

describe('Assign board route', () => {
  it('shows a busy skeleton, never an empty page, while the board loads', async () => {
    getCycleBuilderData.mockReturnValue(new Promise(() => {}));
    renderRoute({
      initialPath: '/app/schedules/ministry-1/cycle-1/assign',
      churchTimezone: 'UTC',
    });
    const loading = await screen.findByRole('status', {
      name: m.builder_board_loading(),
    });
    expect(loading).toHaveAttribute('aria-busy', 'true');
    await waitFor(() =>
      expect(loading.querySelector('[data-slot="skeleton"]')).not.toBeNull(),
    );
    expect(screen.queryByTestId('event-builder-route')).toBeNull();
  });

  it('renders the board as its own page, without the Prepare workspace', async () => {
    renderRoute({
      initialPath: '/app/schedules/ministry-1/cycle-1/assign',
      churchTimezone: 'UTC',
    });

    const board = await screen.findByTestId('event-builder-route');
    expect(screen.getAllByText(/August 2026/).length).toBeGreaterThan(0);
    expect(
      await screen.findByText(
        `10/07 – 12/07/2026 · ${m.schedules_to_prepare()}`,
      ),
    ).toBeVisible();
    expect(board).toHaveAttribute('data-ministry-id', 'ministry-1');
    expect(board).toHaveAttribute('data-cycle-id', 'cycle-1');
    expect(
      screen.queryByTestId('prepare-workspace-page'),
    ).not.toBeInTheDocument();
  });

  it.each([
    ['to_prepare', 'schedules_to_prepare'],
    ['asking', 'schedules_asking_stage'],
    ['assigning', 'schedules_assigning'],
    ['published', 'schedules_published'],
  ] as const)('reads the date range and the %s stage under the title', async (stage, label) => {
    getSchedule.mockResolvedValue({ ...SCHEDULE, stage });
    renderRoute({
      initialPath: '/app/schedules/ministry-1/cycle-1/assign',
      churchTimezone: 'UTC',
    });

    const header = await screen.findByTestId('cycle-builder-header');
    expect(
      await within(header).findByText(`10/07 – 12/07/2026 · ${m[label]()}`),
    ).toBeVisible();
  });

  it('ignores a filter that no longer exists in an old address', async () => {
    renderRoute({
      initialPath:
        '/app/schedules/ministry-1/cycle-1/assign?weekday=0&dateSpan=ends',
      churchTimezone: 'UTC',
    });

    expect(
      await screen.findByTestId('cycle-builder-dates-button'),
    ).toBeInTheDocument();
  });

  it('shows the screen switch with Montar escala as the current screen and Horários one click away', async () => {
    renderRoute({
      initialPath: '/app/schedules/ministry-1/cycle-1/assign?days=2026-07-12',
      churchTimezone: 'UTC',
    });

    const screens = await screen.findByRole('navigation', {
      name: m.schedule_switch_label(),
    });
    const prepare = within(screens).getByRole('link', {
      name: m.schedule_switch_prepare(),
    });
    const assign = within(screens).getByRole('link', {
      name: m.schedule_switch_assign(),
    });
    expect(prepare).toHaveAttribute(
      'href',
      '/app/schedules/ministry-1/cycle-1',
    );
    expect(prepare).not.toHaveAttribute('aria-current');
    expect(assign).toHaveAttribute(
      'href',
      '/app/schedules/ministry-1/cycle-1/assign',
    );
    expect(assign).toHaveAttribute('aria-current', 'page');
  });

  it('offers Exportar on the board', async () => {
    renderRoute({
      initialPath: '/app/schedules/ministry-1/cycle-1/assign',
      churchTimezone: 'UTC',
    });

    await screen.findByTestId('event-builder-route');
    expect(screen.getByRole('button', { name: m.export_open() })).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens Exportar once from ?export=true, then drops it from the URL', async () => {
    const { router } = renderRoute({
      initialPath: '/app/schedules/ministry-1/cycle-1/assign?export=true',
      churchTimezone: 'UTC',
    });

    expect(
      await screen.findByRole('dialog', { name: m.export_dialog_title() }),
    ).toBeVisible();
    await waitFor(() => expect(router.state.location.search).toEqual({}));
  });

  it('refetches on return while keeping the board visible', async () => {
    renderRoute({
      initialPath: '/app/schedules/ministry-1/cycle-1/assign',
      churchTimezone: 'UTC',
    });
    await screen.findByTestId('event-builder-route');
    let resolveRead: ((value: unknown) => void) | undefined;
    getCycleBuilderData.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRead = resolve;
        }),
    );
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await waitFor(() => expect(getCycleBuilderData).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId('event-builder-route')).toBeVisible();
    await act(async () => {
      resolveRead?.({
        cycle: {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-07-10',
          endDate: '2026-07-12',
        },
        volunteers: [],
        roles: [],
        events: [],
      });
    });
    focusManager.setFocused(undefined);
  });

  it('opens the linked swap request only after the leader list arrives', async () => {
    let resolveList: ((value: unknown) => void) | undefined;
    listMinistrySwapRequests.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveList = resolve;
        }),
    );
    const { router } = renderRoute({
      initialPath:
        '/app/schedules/ministry-1/cycle-1/assign?swapRequest=request-1',
      churchTimezone: 'UTC',
    });

    await screen.findByTestId('event-builder-route');
    expect(
      screen.queryByTestId('swap-request-balloon'),
    ).not.toBeInTheDocument();
    expect(toastError).not.toHaveBeenCalled();
    await act(async () => {
      resolveList?.({
        schedules: [
          { cycleId: 'cycle-1', openCount: 1, requests: [swapRequest] },
        ],
      });
    });

    expect(await screen.findByTestId('swap-request-balloon')).toBeVisible();
    expect(screen.getByText('Grace Hopper')).toBeVisible();
    expect(listMinistrySwapRequests).toHaveBeenCalledWith('ministry-1', {
      cycleId: 'cycle-1',
      status: 'open',
    });
    await waitFor(() => expect(router.state.location.search).toEqual({}));
  });

  it('keeps the board and says so for an unknown swap request id', async () => {
    renderRoute({
      initialPath: '/app/schedules/ministry-1/cycle-1/assign?swapRequest=gone',
      churchTimezone: 'UTC',
    });

    await screen.findByTestId('event-builder-route');
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(m.swap_board_not_found()),
    );
    expect(
      screen.queryByTestId('swap-request-balloon'),
    ).not.toBeInTheDocument();
  });

  it('keeps the board and says so when the leader list cannot be read', async () => {
    listMinistrySwapRequests.mockRejectedValue(
      new AxiosError('Not found', undefined, undefined, undefined, {
        status: 404,
      } as AxiosResponse),
    );
    renderRoute({
      initialPath:
        '/app/schedules/ministry-1/cycle-1/assign?swapRequest=request-1',
      churchTimezone: 'UTC',
    });

    expect(await screen.findByTestId('event-builder-route')).toBeVisible();
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(m.swap_board_not_found()),
    );
  });

  it.each([
    '/scheduling/planning-cycles',
    '/scheduling/tailoring',
    '/scheduling/rostering/ministry-1/cycle-1',
  ])('leaves the retired path %s not found', async (path) => {
    renderRoute({ initialPath: path, churchTimezone: 'UTC' });

    expect(
      await screen.findByRole('heading', { name: m.shell_not_found_title() }),
    ).toBeVisible();
    expect(screen.queryByTestId('event-builder-route')).not.toBeInTheDocument();
  });
});

describe('Assign board route: Manter with Desfazer', () => {
  const WINDOW = { undoKey: 'undo-1', endsAt: '2099-01-01T00:00:10.000Z' };

  async function keepGrace() {
    listMinistrySwapRequests.mockResolvedValue({
      schedules: [
        { cycleId: 'cycle-1', openCount: 1, requests: [swapRequest] },
      ],
    });
    keepSwapRequest.mockResolvedValue(WINDOW);
    renderRoute({
      initialPath:
        '/app/schedules/ministry-1/cycle-1/assign?swapRequest=request-1',
      churchTimezone: 'UTC',
    });
    const manter = m.swap_board_keep_action({ name: 'Grace' });
    await userEvent.click(await screen.findByRole('button', { name: manter }));
    const buttons = screen.getAllByRole('button', { name: manter });
    await userEvent.click(buttons[buttons.length - 1] as HTMLElement);
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledOnce());
    const [message, options] = toastSuccess.mock.calls[0] as [
      string,
      { action: { label: string; onClick: () => void } },
    ];
    return { message, options };
  }

  it('shows the undo toast after Manter, and Desfazer reopens the balloon', async () => {
    undoSwapRequest.mockResolvedValue(null);
    const { message, options } = await keepGrace();

    expect(message).toBe(m.swap_board_kept_toast({ name: 'Grace' }));
    expect(options.action.label).toBe(m.undo_toast_action());
    await waitFor(() =>
      expect(
        screen.queryByTestId('swap-request-balloon'),
      ).not.toBeInTheDocument(),
    );
    await act(async () => options.action.onClick());

    expect(undoSwapRequest).toHaveBeenCalledExactlyOnceWith(
      'ministry-1',
      'request-1',
      { undoKey: 'undo-1' },
    );
    expect(await screen.findByTestId('swap-request-balloon')).toBeVisible();
    expect(toastError).not.toHaveBeenCalled();
  });

  it('says plainly that a refused undo changed nothing, and leaves the balloon closed', async () => {
    undoSwapRequest.mockRejectedValue(
      new AxiosError('Conflict', undefined, undefined, undefined, {
        status: 409,
        data: { error: 'UNDO_WINDOW_CLOSED' },
      } as AxiosResponse),
    );
    const { options } = await keepGrace();

    await act(async () => options.action.onClick());

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledExactlyOnceWith(
        m.swap_board_undo_refused(),
      ),
    );
    expect(
      screen.queryByTestId('swap-request-balloon'),
    ).not.toBeInTheDocument();
  });
});

describe('date strip selection in the URL', () => {
  const DAYS = ['2026-07-10', '2026-07-11', '2026-07-12'];
  const path = '/app/schedules/ministry-1/cycle-1/assign';

  beforeEach(() => {
    getCycleBuilderData.mockResolvedValue({
      cycle: {
        id: 'cycle-1',
        name: 'August 2026',
        startDate: '2026-07-10',
        endDate: '2026-07-12',
      },
      volunteers: [],
      roles: [],
      events: DAYS.map((day, index) => ({
        participation: {
          id: `participation-${index}`,
          churchId: 'church-1',
          eventId: `event-${index}`,
          ministryId: 'ministry-1',
          state: 'assigning',
        },
        event: {
          id: `event-${index}`,
          churchId: 'church-1',
          cycleId: 'cycle-1',
          title: `Service ${index}`,
          start: `${day}T09:00:00.000Z`,
          end: `${day}T11:00:00.000Z`,
          status: 'scheduled',
          createdAt: '2026-07-01T09:00:00.000Z',
          updatedAt: '2026-07-01T09:00:00.000Z',
        },
        eventTimeBlocks: [],
      })),
    });
  });

  const pressed = () =>
    within(screen.getByRole('group', { name: m.builder_ui_cycle_dates() }))
      .getAllByTestId('cycle-date-chip')
      .filter((chip) => chip.getAttribute('aria-pressed') === 'true')
      .map((chip) => chip.dataset.date);

  it('shows every date on a fresh visit', async () => {
    renderRoute({ initialPath: path, churchTimezone: 'UTC' });
    await screen.findByRole('group', { name: m.builder_ui_cycle_dates() });
    expect(pressed()).toEqual([]);
  });

  it('restores the selection from ?days= and writes each change back', async () => {
    const user = userEvent.setup();
    const { router } = renderRoute({
      initialPath: `${path}?days=2026-07-11`,
      churchTimezone: 'UTC',
    });
    await screen.findByRole('group', { name: m.builder_ui_cycle_dates() });
    expect(pressed()).toEqual(['2026-07-11']);

    const [first] = screen.getAllByTestId('cycle-date-chip');
    await user.click(first);
    await waitFor(() =>
      expect(router.state.location.search).toEqual({
        days: '2026-07-10,2026-07-11',
      }),
    );
    expect(pressed()).toEqual(['2026-07-10', '2026-07-11']);

    await user.click(screen.getByTestId('cycle-date-strip-clear'));
    await waitFor(() => expect(router.state.location.search).toEqual({}));
    expect(pressed()).toEqual([]);
  });

  it('ignores a malformed ?days= and shows every date', async () => {
    renderRoute({
      initialPath: `${path}?days=not-a-date`,
      churchTimezone: 'UTC',
    });
    await screen.findByRole('group', { name: m.builder_ui_cycle_dates() });
    expect(pressed()).toEqual([]);
  });

  it('drops a well-formed day outside the cycle and keeps the board full', async () => {
    renderRoute({
      initialPath: `${path}?days=2099-01-01`,
      churchTimezone: 'UTC',
    });
    await screen.findByRole('group', { name: m.builder_ui_cycle_dates() });
    expect(pressed()).toEqual([]);
    expect(screen.queryByText(m.builder_ui_no_dates())).not.toBeInTheDocument();
    expect(
      screen.queryByText(m.builder_ui_no_dates_match()),
    ).not.toBeInTheDocument();
  });

  it('dedupes, sorts and drops unknown days from ?days=', async () => {
    renderRoute({
      initialPath: `${path}?days=2026-07-11,2099-01-01,2026-07-10,2026-07-11`,
      churchTimezone: 'UTC',
    });
    await screen.findByRole('group', { name: m.builder_ui_cycle_dates() });
    expect(pressed()).toEqual(['2026-07-10', '2026-07-11']);
  });

  it('keeps ?days= when it consumes a swap request link', async () => {
    const { router } = renderRoute({
      initialPath: `${path}?swapRequest=gone&days=2026-07-12`,
      churchTimezone: 'UTC',
    });
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(m.swap_board_not_found()),
    );
    await waitFor(() =>
      expect(router.state.location.search).toEqual({ days: '2026-07-12' }),
    );
    expect(pressed()).toEqual(['2026-07-12']);
  });
});

it.each([
  'Volunteer',
  'TeamLeader',
])('says only leaders open the board, with a way home, for a %s receiving 403 (#1608)', async () => {
  getCycleBuilderData.mockRejectedValue(
    new AxiosError('Forbidden', undefined, undefined, undefined, {
      status: 403,
    } as AxiosResponse),
  );
  // A swap alert link: consuming its search must not leave the page.
  const path = '/app/schedules/ministry-1/cycle-1/assign';
  const { router } = renderRoute({
    initialPath: `${path}?swapRequest=swap-1`,
    churchTimezone: 'UTC',
  });
  expect(
    await screen.findByRole('heading', {
      name: m.builder_leaders_only_title(),
    }),
  ).toBeVisible();
  expect(
    screen.getByRole('link', { name: m.shell_error_go_home() }),
  ).toHaveAttribute('href', '/app');
  expect(screen.queryByText(m.no_access_title())).not.toBeInTheDocument();
  await waitFor(() => expect(router.state.location.search).toEqual({}));
  expect(router.state.location.pathname).toBe(path);
});

it('shows indistinguishable not found for a foreign Ministry leader receiving 404', async () => {
  getCycleBuilderData.mockRejectedValue(
    new AxiosError('Secret ministry name', undefined, undefined, undefined, {
      status: 404,
    } as AxiosResponse),
  );
  const { router } = renderRoute({
    initialPath: '/app/schedules/ministry-1/cycle-1/assign',
    churchTimezone: 'UTC',
  });
  expect(
    await screen.findByRole('heading', { name: m.shell_not_found_title() }),
  ).toBeVisible();
  expect(screen.queryByText('Secret ministry name')).not.toBeInTheDocument();
  expect(router.state.location.pathname).toBe(
    '/app/schedules/ministry-1/cycle-1/assign',
  );
});

it('keeps a failed board read on the page, with a retry that loads it', async () => {
  getCycleBuilderData.mockRejectedValueOnce(
    new AxiosError('Failed', undefined, undefined, undefined, {
      // A 4xx is not retried by itself, so the leader's retry is what loads it.
      status: 400,
    } as AxiosResponse),
  );
  renderRoute({
    initialPath: '/app/schedules/ministry-1/cycle-1/assign',
    churchTimezone: 'UTC',
  });
  await userEvent.click(
    within(
      await screen.findByTestId('builder-retryable-error-state'),
    ).getByRole('button'),
  );
  expect(await screen.findByTestId('event-builder-route')).toBeVisible();
});

it('preserves the assign destination when signed out', async () => {
  getSession.mockResolvedValue({ data: null });
  const path = '/app/schedules/ministry-1/cycle-1/assign';
  const { router } = renderRoute({ initialPath: path, churchTimezone: 'UTC' });
  await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
  expect(router.state.location.search).toEqual({ redirect: path });
});

it('preserves the assign destination when the board read returns 401', async () => {
  getSession
    .mockResolvedValueOnce({ data: { user: { id: 'u1' } } })
    .mockResolvedValue({ data: null });
  getCycleBuilderData.mockRejectedValue(
    new AxiosError('Signed out', undefined, undefined, undefined, {
      status: 401,
    } as AxiosResponse),
  );
  const path = '/app/schedules/ministry-1/cycle-1/assign';
  const { router } = renderRoute({ initialPath: path, churchTimezone: 'UTC' });
  await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
  expect(router.state.location.search).toEqual({ redirect: path });
});

it('preserves the current board destination when the session expires after switching boards', async () => {
  const { router } = renderRoute({
    initialPath: '/app/schedules/ministry-1/cycle-1/assign',
    churchTimezone: 'UTC',
  });
  await screen.findByTestId('event-builder-route');
  getCycleBuilderData.mockImplementationOnce(() => {
    getSession.mockResolvedValue({ data: null });
    return Promise.reject(
      new AxiosError('Signed out', undefined, undefined, undefined, {
        status: 401,
      } as AxiosResponse),
    );
  });
  const path = '/app/schedules/ministry-2/cycle-2/assign';
  await act(async () => {
    await router.navigate({
      to: '/app/schedules/$ministryId/$cycleId/assign',
      params: { ministryId: 'ministry-2', cycleId: 'cycle-2' },
    });
  });
  await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
  expect(router.state.location.search).toEqual({ redirect: path });
});

interface AnswersReadInput {
  asked: number;
  confirmed?: number;
  /** Who Remind would reach; every not-confirmed person unless set. */
  remindable?: number;
  answerBy?: string | null;
  remindAvailableAt?: string | null;
}

/** The answers panel's read: how many were asked and how many answered. */
function answersRead({
  asked,
  confirmed = asked,
  remindable = asked - confirmed,
  answerBy = null,
  remindAvailableAt = null,
}: AnswersReadInput) {
  const statuses = Array.from({ length: asked }, (_, index) => ({
    volunteerId: `volunteer-${index}`,
    volunteerName: index < confirmed ? `Answered ${index}` : `Pending ${index}`,
    state: index < confirmed ? 'confirmed' : 'pending',
    unavailableShiftCount: 0,
    shiftCount: 1,
  }));
  return {
    asked,
    confirmed,
    remindable,
    answerBy,
    remindAvailableAt,
    counts: {
      pending: asked - confirmed,
      available: confirmed,
      unavailable: 0,
    },
    nextCursor: null,
    statuses,
  };
}

interface PublishableBoardInput {
  assignedVolunteerIds: string[];
  /** The Shift's start; it lies ahead unless a test says otherwise. */
  start?: string;
  /** The Event's participation state; assigning unless a test says otherwise. */
  state?: 'preparing' | 'availability_requested' | 'assigning' | 'published';
  /** The Cycle's last day; it lies ahead unless a test says otherwise. */
  endDate?: string;
}

/** One assigning Event with one Shift asking for a single person. */
function publishableBoard({
  assignedVolunteerIds,
  start = '2030-08-02T09:00:00.000Z',
  state = 'assigning',
  endDate = '2030-08-31',
}: PublishableBoardInput) {
  const end = '2030-08-02T11:00:00.000Z';
  const assignments = assignedVolunteerIds.map((volunteerId) => ({
    id: `assignment-${volunteerId}`,
    churchId: 'church-1',
    eventTimeBlockId: 'block-1',
    participationId: 'participation-1',
    shiftId: 'shift-1',
    volunteerId,
    roleId: 'role-1',
    shiftRequirementId: 'requirement-1',
    status: 'pending',
    assignedAt: '2030-08-01T09:00:00.000Z',
    lateMark: false,
  }));
  return {
    affectedVolunteerCount: 0,
    cycle: {
      id: 'cycle-1',
      name: 'August 2030',
      startDate: '2030-08-01',
      endDate,
    },
    volunteers: [],
    roles: [{ id: 'role-1', name: 'Greeter' }],
    events: [
      {
        participation: { id: 'participation-1', state },
        event: {
          id: 'event-1',
          title: 'Sunday Gathering',
          start,
          end,
          status: 'scheduled',
        },
        eventTimeBlocks: [
          {
            eventTimeBlock: { id: 'block-1', startTime: start, endTime: end },
            included: true,
            cancelled: false,
            shifts: [
              {
                shift: { id: 'shift-1', startTime: start, endTime: end },
                requirements: [
                  {
                    id: 'requirement-1',
                    roleId: 'role-1',
                    sectorId: 'sector-1',
                    sectorName: 'Main',
                    peopleNeeded: 1,
                  },
                ],
                assignments,
                eligibleVolunteers: [],
              },
            ],
          },
        ],
      },
    ],
  };
}

/** Opens the board, then Publish; resolves to the confirmation. */
async function openPublishConfirmation() {
  const user = userEvent.setup();
  renderRoute({
    initialPath: '/app/schedules/ministry-1/cycle-1/assign',
    churchTimezone: 'UTC',
  });
  await user.click(
    await screen.findByRole('button', { name: m.builder_ui_publish() }),
  );
  const dialog = await screen.findByRole('dialog', {
    name: m.builder_ui_publish_title(),
  });
  return { user, dialog };
}

/** Opens the board, then Publish and the dialog's own Publish. */
async function publishFromBoard() {
  const { user, dialog } = await openPublishConfirmation();
  await user.click(
    within(dialog).getByRole('button', { name: m.builder_ui_publish() }),
  );
  return user;
}

describe('Assign board route: publish', () => {
  beforeEach(() => {
    getSchedule.mockResolvedValue({
      ...SCHEDULE,
      stage: 'assigning',
      gapCount: 0,
    });
  });

  it('publishes a full Schedule unconfirmed, refreshes the board and the summary, and closes', async () => {
    getCycleBuilderData.mockResolvedValue(
      publishableBoard({ assignedVolunteerIds: ['ana'] }),
    );
    publishCycle.mockResolvedValue({ published: true });

    const { dialog } = await openPublishConfirmation();
    expect(within(dialog).getByText(m.builder_ui_publish_full())).toBeVisible();
    const boardReads = getCycleBuilderData.mock.calls.length;
    const summaryReads = getSchedule.mock.calls.length;
    await waitFor(() => expect(getCycleParticipation).toHaveBeenCalled());
    const blockReads = getCycleParticipation.mock.calls.length;
    await userEvent.click(
      within(dialog).getByRole('button', { name: m.builder_ui_publish() }),
    );

    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledExactlyOnceWith(
        m.builder_logic_cycle_published(),
      ),
    );
    expect(publishCycle).toHaveBeenCalledExactlyOnceWith(
      'cycle-1',
      { confirmBelowFull: false },
      { ministryId: 'ministry-1' },
    );
    // One fresh read of each: publishing invalidates the board and the summary once.
    expect(getCycleBuilderData).toHaveBeenCalledTimes(boardReads + 1);
    expect(getSchedule).toHaveBeenCalledTimes(summaryReads + 1);
    // The block list's coverage, read by the footers, follows too.
    expect(getCycleParticipation).toHaveBeenCalledTimes(blockReads + 1);
    expect(toastWarning).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it("confirms the summary's open places and the unanswered people, and says publishing notifies and can't be undone", async () => {
    getCycleBuilderData.mockResolvedValue(
      publishableBoard({ assignedVolunteerIds: [] }),
    );
    getSchedule.mockResolvedValue({
      ...SCHEDULE,
      stage: 'assigning',
      gapCount: 2,
    });
    getCycleAvailabilityStatus.mockResolvedValue(
      answersRead({ asked: 9, confirmed: 2 }),
    );
    publishCycle.mockResolvedValue({ published: true });

    const { user, dialog } = await openPublishConfirmation();
    expect(
      within(dialog).getByText(m.prepare_publish_gaps_other({ count: 2 })),
    ).toBeVisible();
    expect(
      within(dialog).getByText(
        m.prepare_publish_unanswered_other({ count: 7 }),
      ),
    ).toBeVisible();
    expect(
      within(dialog).getByText(m.prepare_publish_notifications()),
    ).toBeVisible();
    await user.click(
      within(dialog).getByRole('button', { name: m.builder_ui_publish() }),
    );

    await waitFor(() => expect(toastSuccess).toHaveBeenCalledOnce());
    expect(publishCycle).toHaveBeenCalledExactlyOnceWith(
      'cycle-1',
      { confirmBelowFull: true },
      { ministryId: 'ministry-1' },
    );
  });

  it('reads the open places afresh when the confirmation opens, after places were filled', async () => {
    getCycleBuilderData.mockResolvedValue(
      publishableBoard({ assignedVolunteerIds: ['ana'] }),
    );
    let gapCount = 1;
    getSchedule.mockImplementation(async () => ({
      ...SCHEDULE,
      stage: 'assigning',
      gapCount,
    }));
    publishCycle.mockResolvedValue({ published: true });
    const user = userEvent.setup();
    renderRoute({
      initialPath: '/app/schedules/ministry-1/cycle-1/assign',
      churchTimezone: 'UTC',
    });
    const publish = await screen.findByRole('button', {
      name: m.builder_ui_publish(),
    });
    await waitFor(() => expect(getSchedule).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 50));
    // The leader filled the last place after the summary was read.
    gapCount = 0;
    await user.click(publish);
    const dialog = await screen.findByRole('dialog', {
      name: m.builder_ui_publish_title(),
    });
    expect(
      await within(dialog).findByText(m.builder_ui_publish_full()),
    ).toBeVisible();
    await user.click(
      within(dialog).getByRole('button', { name: m.builder_ui_publish() }),
    );

    await waitFor(() => expect(toastSuccess).toHaveBeenCalledOnce());
    expect(publishCycle).toHaveBeenCalledExactlyOnceWith(
      'cycle-1',
      { confirmBelowFull: false },
      { ministryId: 'ministry-1' },
    );
  });

  it('does not count a started Shift below its headcount as below full', async () => {
    // The Shift started an hour before now; nobody is on it.
    getCycleBuilderData.mockResolvedValue(
      publishableBoard({
        assignedVolunteerIds: [],
        start: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      }),
    );
    publishCycle.mockResolvedValue({ published: true });

    const { user, dialog } = await openPublishConfirmation();
    expect(within(dialog).getByText(m.builder_ui_publish_full())).toBeVisible();
    await user.click(
      within(dialog).getByRole('button', { name: m.builder_ui_publish() }),
    );

    await waitFor(() => expect(toastSuccess).toHaveBeenCalledOnce());
    expect(publishCycle).toHaveBeenCalledExactlyOnceWith(
      'cycle-1',
      { confirmBelowFull: false },
      { ministryId: 'ministry-1' },
    );
  });

  it('words one open place and one unanswered person in the singular', async () => {
    getCycleBuilderData.mockResolvedValue(
      publishableBoard({ assignedVolunteerIds: [] }),
    );
    getSchedule.mockResolvedValue({
      ...SCHEDULE,
      stage: 'asking',
      gapCount: 1,
    });
    getCycleAvailabilityStatus.mockResolvedValue(
      answersRead({ asked: 3, confirmed: 2 }),
    );

    const { dialog } = await openPublishConfirmation();
    expect(
      within(dialog).getByText(m.prepare_publish_gaps_one({ count: 1 })),
    ).toBeVisible();
    expect(
      within(dialog).getByText(m.prepare_publish_unanswered_one({ count: 1 })),
    ).toBeVisible();
    expect(m.prepare_publish_gaps_one({ count: 1 }, { locale: 'en' })).toBe(
      '1 place still needs people. Publish anyway?',
    );
    expect(m.prepare_publish_gaps_one({ count: 1 }, { locale: 'pt-BR' })).toBe(
      '1 vaga ainda precisa de pessoas. Publicar mesmo assim?',
    );
    expect(
      m.prepare_publish_unanswered_one({ count: 1 }, { locale: 'en' }),
    ).toBe('1 person has not answered availability yet.');
    expect(
      m.prepare_publish_unanswered_one({ count: 1 }, { locale: 'pt-BR' }),
    ).toBe('1 pessoa ainda não respondeu à disponibilidade.');
  });

  it('says nobody is assigned and keeps Publicar off', async () => {
    getCycleBuilderData.mockResolvedValue(
      publishableBoard({ assignedVolunteerIds: [] }),
    );
    getSchedule.mockResolvedValue({ ...SCHEDULE, assignedCount: 0 });

    const { user, dialog } = await openPublishConfirmation();

    expect(
      await within(dialog).findByText(m.builder_ui_publish_nobody()),
    ).toBeVisible();
    const publish = within(dialog).getByRole('button', {
      name: m.builder_ui_publish(),
    });
    expect(publish).toHaveAttribute('aria-disabled', 'true');
    expect(publish).toHaveAccessibleDescription(
      m.builder_ui_publish_nobody_reason(),
    );
    await user.click(publish);
    expect(publishCycle).not.toHaveBeenCalled();
  });

  it('reads the Schedule again after a refusal: the last person was taken off', async () => {
    getCycleBuilderData.mockResolvedValue(
      publishableBoard({ assignedVolunteerIds: ['ana'] }),
    );
    getSchedule.mockResolvedValue({ ...SCHEDULE, assignedCount: 1 });
    publishCycle.mockImplementation(async () => {
      getSchedule.mockResolvedValue({ ...SCHEDULE, assignedCount: 0 });
      throw new Error('refused');
    });

    await publishFromBoard();

    expect(
      await within(screen.getByRole('dialog')).findByText(
        m.builder_ui_publish_nobody(),
      ),
    ).toBeVisible();
    expect(toastError).toHaveBeenCalledOnce();
  });

  it('keeps the confirmation open and says publishing failed when the request errors', async () => {
    getCycleBuilderData.mockResolvedValue(
      publishableBoard({ assignedVolunteerIds: ['ana'] }),
    );
    publishCycle.mockRejectedValue(new Error('offline'));

    await publishFromBoard();

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledExactlyOnceWith(
        m.common_publish_failed(),
      ),
    );
    expect(screen.getByRole('dialog')).toBeVisible();
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it('publishes nothing when the confirmation is cancelled', async () => {
    getCycleBuilderData.mockResolvedValue(
      publishableBoard({ assignedVolunteerIds: ['ana'] }),
    );

    const { user, dialog } = await openPublishConfirmation();
    await user.click(
      within(dialog).getByRole('button', { name: m.builder_ui_cancel() }),
    );

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(publishCycle).not.toHaveBeenCalled();
  });

  it('keeps the dialog open with the server gap count when publish is refused', async () => {
    getCycleBuilderData.mockResolvedValue(
      publishableBoard({ assignedVolunteerIds: ['ana'] }),
    );
    publishCycle
      .mockResolvedValueOnce({ published: false, gapCount: 2 })
      .mockResolvedValueOnce({ published: true });

    const user = await publishFromBoard();

    const confirmation = await screen.findByRole('dialog');
    expect(
      await within(confirmation).findByText(
        m.prepare_publish_gaps_other({ count: 2 }),
      ),
    ).toBeVisible();
    expect(toastWarning).not.toHaveBeenCalled();
    expect(toastSuccess).not.toHaveBeenCalled();
    await user.click(
      within(confirmation).getByRole('button', {
        name: m.builder_ui_publish(),
      }),
    );

    await waitFor(() => expect(toastSuccess).toHaveBeenCalledOnce());
    expect(publishCycle).toHaveBeenCalledTimes(2);
    expect(publishCycle).toHaveBeenLastCalledWith(
      'cycle-1',
      { confirmBelowFull: true },
      { ministryId: 'ministry-1' },
    );
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
  });

  it('forgets the refusal when the leader cancels the confirmation', async () => {
    getCycleBuilderData.mockResolvedValue(
      publishableBoard({ assignedVolunteerIds: ['ana'] }),
    );
    publishCycle.mockResolvedValue({ published: false, gapCount: 2 });

    const user = await publishFromBoard();
    const refusal = await screen.findByRole('dialog');
    await within(refusal).findByText(
      m.prepare_publish_gaps_other({ count: 2 }),
    );
    await user.click(
      within(refusal).getByRole('button', { name: m.builder_ui_cancel() }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    await user.click(
      screen.getByRole('button', { name: m.builder_ui_publish() }),
    );

    expect(
      within(await screen.findByRole('dialog')).getByText(
        m.builder_ui_publish_full(),
      ),
    ).toBeVisible();
    expect(publishCycle).toHaveBeenCalledOnce();
  });
});

describe('Assign board route: send updates', () => {
  it('sends the unsent changes of a published Schedule from Enviar atualizações', async () => {
    getSchedule.mockResolvedValue({ ...SCHEDULE, stage: 'published' });
    getCycleBuilderData.mockResolvedValue({
      ...publishableBoard({
        assignedVolunteerIds: ['ana'],
        state: 'published',
      }),
      affectedVolunteerCount: 2,
    });
    sendScheduleUpdates.mockResolvedValue({});
    const user = userEvent.setup();
    renderRoute({
      initialPath: '/app/schedules/ministry-1/cycle-1/assign',
      churchTimezone: 'UTC',
    });

    await user.click(
      await screen.findByRole('button', {
        name: m.builder_send_updates({ count: 2 }),
      }),
    );

    await waitFor(() =>
      expect(sendScheduleUpdates).toHaveBeenCalledExactlyOnceWith('cycle-1', {
        ministryId: 'ministry-1',
      }),
    );
  });

  it('drops Enviar atualizações once another tab already sent them', async () => {
    getSchedule.mockResolvedValue({ ...SCHEDULE, stage: 'published' });
    const board = publishableBoard({
      assignedVolunteerIds: ['ana'],
      state: 'published',
    });
    getCycleBuilderData.mockResolvedValue({
      ...board,
      affectedVolunteerCount: 2,
    });
    sendScheduleUpdates.mockImplementation(async () => {
      getCycleBuilderData.mockResolvedValue({
        ...board,
        affectedVolunteerCount: 0,
      });
      throw {
        isAxiosError: true,
        response: { status: 409, data: { error: 'NO_UNSENT_CHANGES' } },
      };
    });
    const user = userEvent.setup();
    renderRoute({
      initialPath: '/app/schedules/ministry-1/cycle-1/assign',
      churchTimezone: 'UTC',
    });
    const name = m.builder_send_updates({ count: 2 });

    await user.click(await screen.findByRole('button', { name }));

    await waitFor(() =>
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument(),
    );
  });
});

/** Opens Montar escala and resolves to its Respostas column. */
/** A meter row's visible words, track aside: its title, short value and note. */
function meterWords(meter: HTMLElement) {
  const [title, , value, note] = Array.from(meter.children);
  return {
    title: title?.textContent,
    value: value?.textContent,
    note: note?.textContent,
  };
}

/** Opens Montar escala; resolves to its action row, where the answers live. */
async function openAnswersRow() {
  const user = userEvent.setup();
  renderRoute({
    initialPath: '/app/schedules/ministry-1/cycle-1/assign',
    churchTimezone: 'UTC',
  });
  const bar = await screen.findByTestId('cycle-builder-work-bar');
  return { user, bar, meter: within(bar).getByTestId('cycle-builder-answers') };
}

describe('Assign board route: answers', () => {
  beforeEach(() => {
    getSchedule.mockResolvedValue({ ...SCHEDULE, stage: 'asking' });
    getCycleBuilderData.mockResolvedValue(
      publishableBoard({
        assignedVolunteerIds: [],
        state: 'availability_requested',
      }),
    );
    getCycleAvailabilityStatus.mockResolvedValue(
      answersRead({ asked: 3, confirmed: 1, answerBy: '2030-08-20' }),
    );
  });

  it('meters who answered as a short ratio and the deadline, with the full sentence as the bar value', async () => {
    const { bar, meter } = await openAnswersRow();

    const progress = await within(meter).findByRole('progressbar', {
      name: m.answers_title(),
    });
    expect(progress).toHaveAttribute(
      'aria-valuetext',
      m.answers_confirmed_count({ confirmed: 1, asked: 3 }),
    );
    expect(progress).toHaveAttribute('aria-valuenow', '33');
    expect(meterWords(meter)).toEqual({
      title: m.answers_title(),
      value: '1/3',
      note: m.builder_meter_deadline({ date: '20/08' }),
    });
    expect(
      within(meter).getByText(m.builder_meter_deadline({ date: '20/08' })),
    ).not.toHaveClass('text-destructive');
    // Who is still to answer is the reminder's count, in the same row.
    expect(
      await within(bar).findByRole('button', {
        name: m.answers_remind({ count: 2 }),
      }),
    ).toBeVisible();
  });

  it('says the deadline has passed, in the danger tone, while someone is still to answer', async () => {
    getCycleAvailabilityStatus.mockResolvedValue(
      answersRead({ asked: 3, confirmed: 1, answerBy: '2020-08-20' }),
    );
    const { meter } = await openAnswersRow();

    expect(
      await within(meter).findByText(
        m.builder_meter_deadline_overdue({ date: '20/08' }),
      ),
    ).toHaveClass('text-destructive');
  });

  it('puts Ver respostas and Lembrar among the Schedule actions, once availability is asked', async () => {
    const { bar } = await openAnswersRow();

    const answersActions = await within(bar).findByTestId(
      'cycle-builder-answers-actions',
    );
    expect(
      within(bar).getByTestId('cycle-builder-schedule-actions'),
    ).toContainElement(answersActions);
    expect(
      within(answersActions)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual([
      m.answers_view_roster(),
      // Short on screen so Publicar keeps the row at 1440; the full sentence names it.
      m.builder_answers_remind_short({ count: 2 }),
    ]);
    expect(
      within(answersActions).getByRole('button', {
        name: m.answers_remind({ count: 2 }),
      }),
    ).toHaveTextContent(m.builder_answers_remind_short({ count: 2 }));
  });

  it('opens the answers panel in a sheet with its roster, filters and search', async () => {
    const { user, bar } = await openAnswersRow();

    await user.click(
      await within(bar).findByRole('button', {
        name: m.answers_view_roster(),
      }),
    );

    const sheet = await screen.findByRole('dialog', {
      name: m.answers_title(),
    });
    expect(
      within(sheet).getByRole('radiogroup', { name: m.answers_view_roster() }),
    ).toBeVisible();
    expect(await within(sheet).findByText('Pending 1')).toBeVisible();
    expect(
      within(sheet).getByRole('textbox', { name: m.answers_search() }),
    ).toBeVisible();
    expect(
      within(sheet).getByRole('button', { name: m.answers_edit_deadline() }),
    ).toBeVisible();
  });

  it('moves the deadline from the sheet and shows it beside the meter', async () => {
    let answerBy = '2030-08-20';
    getCycleAvailabilityStatus.mockImplementation(async () =>
      answersRead({ asked: 3, confirmed: 1, answerBy }),
    );
    setAvailabilityDeadline.mockImplementation(async (_cycleId, body) => {
      answerBy = body.answerBy;
      return { answerBy };
    });
    const { user, bar, meter } = await openAnswersRow();
    await user.click(
      await within(bar).findByRole('button', {
        name: m.answers_view_roster(),
      }),
    );
    const sheet = await screen.findByRole('dialog', {
      name: m.answers_title(),
    });

    await user.click(
      within(sheet).getByRole('button', { name: m.answers_edit_deadline() }),
    );
    await pickCalendarDate({
      user,
      trigger: within(sheet).getByRole('button', {
        name: m.answers_deadline(),
      }),
      date: '2030-08-25',
    });

    await waitFor(() =>
      expect(setAvailabilityDeadline).toHaveBeenLastCalledWith('cycle-1', {
        ministryId: 'ministry-1',
        answerBy: '2030-08-25',
      }),
    );
    expect(
      await within(meter).findByText(
        m.builder_meter_deadline({ date: '25/08' }),
      ),
    ).toBeInTheDocument();
  });

  it('reminds who has not answered from the action row, then waits out the cooldown', async () => {
    remindSchedule.mockImplementation(async () => {
      getCycleAvailabilityStatus.mockResolvedValue(
        answersRead({
          asked: 3,
          confirmed: 1,
          remindAvailableAt: '2099-01-01T17:00:00Z',
        }),
      );
      return {
        remindedCount: 2,
        newCheckCount: 0,
        remindAvailableAt: '2099-01-01T17:00:00Z',
      };
    });
    const { user, bar } = await openAnswersRow();

    await user.click(
      await within(bar).findByRole('button', {
        name: m.answers_remind({ count: 2 }),
      }),
    );

    expect(remindSchedule).toHaveBeenCalledExactlyOnceWith('cycle-1', {
      ministryId: 'ministry-1',
    });
    const cooling = await within(bar).findByRole('button', {
      name: m.answers_remind_at({ time: '17:00' }),
    });
    expect(cooling).toHaveAttribute('aria-disabled', 'true');
    await user.click(cooling);
    expect(remindSchedule).toHaveBeenCalledOnce();
  });

  it('keeps Lembrar on a published Schedule while someone has not confirmed, with no deadline edit', async () => {
    getSchedule.mockResolvedValue({ ...SCHEDULE, stage: 'published' });
    getCycleBuilderData.mockResolvedValue(
      publishableBoard({ assignedVolunteerIds: [], state: 'published' }),
    );
    remindSchedule.mockResolvedValue({
      remindedCount: 2,
      newCheckCount: 0,
      remindAvailableAt: '2099-01-01T17:00:00Z',
    });
    const { user, bar } = await openAnswersRow();

    await user.click(
      await within(bar).findByRole('button', {
        name: m.answers_remind({ count: 2 }),
      }),
    );

    expect(remindSchedule).toHaveBeenCalledExactlyOnceWith('cycle-1', {
      ministryId: 'ministry-1',
    });
    await user.click(
      within(bar).getByRole('button', { name: m.answers_view_roster() }),
    );
    const sheet = await screen.findByRole('dialog', {
      name: m.answers_title(),
    });
    expect(
      await within(sheet).findByTestId('answers-remind'),
    ).toBeInTheDocument();
    expect(
      within(sheet).queryByRole('button', { name: m.answers_edit_deadline() }),
    ).toBeNull();
  });

  it('drops Lembrar from a published Schedule when nobody not confirmed has an open spot', async () => {
    getSchedule.mockResolvedValue({ ...SCHEDULE, stage: 'published' });
    getCycleBuilderData.mockResolvedValue(
      publishableBoard({ assignedVolunteerIds: [], state: 'published' }),
    );
    getCycleAvailabilityStatus.mockResolvedValue(
      answersRead({ asked: 3, confirmed: 1, remindable: 0 }),
    );
    const { bar } = await openAnswersRow();

    expect(
      await within(bar).findByRole('button', {
        name: m.answers_view_roster(),
      }),
    ).toBeVisible();
    expect(within(bar).queryByTestId('answers-remind')).toBeNull();
  });

  it('offers no reminder on a published Schedule of a past Cycle', async () => {
    getSchedule.mockResolvedValue({
      ...SCHEDULE,
      stage: 'published',
      cycle: { ...SCHEDULE.cycle, state: 'past' },
    });
    getCycleBuilderData.mockResolvedValue(
      publishableBoard({ assignedVolunteerIds: [], state: 'published' }),
    );
    const { bar } = await openAnswersRow();

    expect(
      await within(bar).findByRole('button', { name: m.answers_view_roster() }),
    ).toBeVisible();
    expect(within(bar).queryByTestId('answers-remind')).toBeNull();
  });

  it('offers no reminder once everyone has answered', async () => {
    getCycleAvailabilityStatus.mockResolvedValue(
      answersRead({ asked: 3, confirmed: 3 }),
    );
    const { bar, meter } = await openAnswersRow();

    expect(
      await within(bar).findByRole('button', { name: m.answers_view_roster() }),
    ).toBeVisible();
    expect(meterWords(meter)).toEqual({
      title: m.answers_title(),
      value: '3/3',
      note: '',
    });
    expect(within(bar).queryByTestId('answers-remind')).toBeNull();
  });

  it('says briefly that the answers did not load, and reads them again from Retry', async () => {
    getCycleAvailabilityStatus.mockRejectedValueOnce(new Error('offline'));
    const { user, meter } = await openAnswersRow();

    const alert = await within(meter).findByRole('alert');
    expect(alert).toHaveTextContent(m.builder_meter_error());
    expect(alert).toHaveClass('text-destructive');
    expect(within(meter).queryByRole('progressbar')).toBeNull();
    await user.click(
      within(meter).getByRole('button', { name: m.schedules_retry() }),
    );

    expect(
      await within(meter).findByRole('progressbar', {
        name: m.answers_title(),
      }),
    ).toHaveAttribute(
      'aria-valuetext',
      m.answers_confirmed_count({ confirmed: 1, asked: 3 }),
    );
    expect(within(meter).queryByRole('alert')).toBeNull();
  });

  it('says nobody was asked, with no ratio, bar, answers or reminder, when the ask reached no one', async () => {
    getCycleAvailabilityStatus.mockResolvedValue(answersRead({ asked: 0 }));
    const { bar, meter } = await openAnswersRow();

    expect(
      await within(meter).findByText(m.builder_meter_nobody()),
    ).toBeVisible();
    expect(meterWords(meter)).toEqual({
      title: m.answers_title(),
      value: '',
      note: m.builder_meter_nobody(),
    });
    expect(within(meter).queryByRole('progressbar')).toBeNull();
    expect(
      within(bar).queryByTestId('cycle-builder-answers-actions'),
    ).toBeNull();
    expect(within(bar).queryByTestId('answers-remind')).toBeNull();
  });

  it('says availability has not been asked yet, with no answers or reminder', async () => {
    getCycleBuilderData.mockResolvedValue(
      publishableBoard({ assignedVolunteerIds: [], state: 'preparing' }),
    );
    const { user, bar, meter } = await openAnswersRow();

    expect(meterWords(meter)).toEqual({
      title: m.answers_title(),
      value: '',
      note: m.builder_meter_not_asked(),
    });
    // The full sentence is a tap or a keypress away, not hover-only.
    await user.click(
      within(meter).getByRole('button', {
        name: m.builder_meter_not_asked_info(),
      }),
    );
    expect(
      await screen.findByText(m.builder_answers_not_asked_line()),
    ).toBeVisible();
    expect(within(meter).queryByTitle(/./)).toBeNull();
    expect(within(meter).queryByRole('progressbar')).toBeNull();
    expect(
      within(bar).queryByTestId('cycle-builder-answers-actions'),
    ).toBeNull();
    expect(
      within(bar).queryByRole('button', { name: m.answers_view_roster() }),
    ).toBeNull();
    expect(getCycleAvailabilityStatus).not.toHaveBeenCalled();
  });

  it.each([
    [
      'published',
      publishableBoard({ assignedVolunteerIds: [], state: 'published' }),
      'open',
      // Lembrar reaches who can still fill an open spot (#1423).
      true,
    ],
    // Past by the server's Cycle state, though the board's last day lies ahead.
    ['past', publishableBoard({ assignedVolunteerIds: [] }), 'past', false],
  ] as const)('keeps the answers read-only on a %s Schedule: no deadline or edit', async (_case, board, cycleState, reminds) => {
    getCycleBuilderData.mockResolvedValue(board);
    getSchedule.mockResolvedValue({
      ...SCHEDULE,
      stage: 'asking',
      cycle: { ...SCHEDULE.cycle, state: cycleState },
    });
    const { user, bar, meter } = await openAnswersRow();

    const view = await within(bar).findByRole('button', {
      name: m.answers_view_roster(),
    });
    // The deadline is the open ask's: a record names none.
    expect(meterWords(meter)).toEqual({
      title: m.answers_title(),
      value: '1/3',
      note: '',
    });
    expect(within(bar).queryByTestId('answers-remind') !== null).toBe(reminds);
    await user.click(view);
    const sheet = await screen.findByRole('dialog', {
      name: m.answers_title(),
    });
    expect(await within(sheet).findByText('Pending 1')).toBeVisible();
    expect(
      within(sheet).queryByRole('button', { name: m.answers_edit_deadline() }),
    ).toBeNull();
    expect(within(sheet).queryByTestId('answers-remind') !== null).toBe(
      reminds,
    );
  });
});

interface ParticipationReadInput {
  /** Volunteers who answered available for every Shift of block-1. */
  available: number;
}

/** The Schedule page's block read, as far as the board reads it: block-1's coverage. */
function participationRead({ available }: ParticipationReadInput) {
  return {
    events: [
      {
        eventTimeBlocks: [
          {
            eventTimeBlock: { id: 'block-1' },
            answerCoverage: { available, needed: 1 },
          },
        ],
      },
    ],
    dayMarkers: [],
    totals: { blocks: 1, needsAttention: 0 },
  };
}

interface FooterOnBoardInput {
  /** The Event's participation state, which says whether availability was asked. */
  state: PublishableBoardInput['state'];
  available: number;
  /** Who has answered; the asked count is 2. */
  confirmed?: number;
  assignedVolunteerIds?: string[];
}

/** Opens a board with one Shift needing one person; resolves to its footer. */
async function footerOnBoard({
  state,
  available,
  confirmed = 2,
  assignedVolunteerIds = [],
}: FooterOnBoardInput) {
  getCycleAvailabilityStatus.mockResolvedValue(
    answersRead({ asked: 2, confirmed }),
  );
  getCycleParticipation.mockResolvedValue(participationRead({ available }));
  getCycleBuilderData.mockResolvedValue(
    publishableBoard({ assignedVolunteerIds, state }),
  );
  renderRoute({
    initialPath: '/app/schedules/ministry-1/cycle-1/assign',
    churchTimezone: 'UTC',
  });
  return screen.findByTestId('cycle-shift-footer-shift-1');
}

describe('Assign board route: each Shift says who is placed and who is available', () => {
  it('shows only who is placed before availability is asked', async () => {
    const footer = await footerOnBoard({ state: 'preparing', available: 3 });

    expect(footer).toHaveTextContent(
      m.builder_ui_shift_assigned({ assigned: 0, needed: 1 }),
    );
    // The participation read would say 3; before asking nobody was asked.
    expect(footer).not.toHaveTextContent(
      m.builder_ui_shift_available_many({ count: 3 }),
    );
    expect(getCycleParticipation).not.toHaveBeenCalled();
  });

  it('adds how many answered available once availability is asked', async () => {
    const footer = await footerOnBoard({
      state: 'availability_requested',
      available: 3,
    });

    await waitFor(() =>
      expect(footer).toHaveTextContent(
        `${m.builder_ui_shift_assigned({ assigned: 0, needed: 1 })} · ${m.builder_ui_shift_available_many({ count: 3 })}`,
      ),
    );
    expect(
      within(footer).queryByRole('img', {
        name: m.builder_ui_shift_short_available(),
      }),
    ).toBeNull();
  });

  it('words a single available person in the singular', async () => {
    const footer = await footerOnBoard({ state: 'assigning', available: 1 });

    await waitFor(() =>
      expect(footer).toHaveTextContent(m.builder_ui_shift_available_one()),
    );
  });

  it('warns, beyond colour, when answers are closed and fewer are available than needed', async () => {
    const footer = await footerOnBoard({ state: 'assigning', available: 0 });

    expect(
      await within(footer).findByRole('img', {
        name: m.builder_ui_shift_short_available(),
      }),
    ).toBeVisible();
    expect(footer).toHaveTextContent(
      m.builder_ui_shift_available_many({ count: 0 }),
    );
  });

  it('stays neutral while unanswered people could still cover the Shift', async () => {
    const footer = await footerOnBoard({
      state: 'availability_requested',
      available: 0,
      confirmed: 1,
    });

    await waitFor(() =>
      expect(footer).toHaveTextContent(
        m.builder_ui_shift_available_many({ count: 0 }),
      ),
    );
    expect(
      within(footer).queryByRole('img', {
        name: m.builder_ui_shift_short_available(),
      }),
    ).toBeNull();
  });

  it('does not warn about a Shift already full', async () => {
    const footer = await footerOnBoard({
      state: 'assigning',
      available: 0,
      assignedVolunteerIds: ['ana'],
    });

    await waitFor(() =>
      expect(footer).toHaveTextContent(
        `${m.builder_ui_shift_assigned({ assigned: 1, needed: 1 })} · ${m.builder_ui_shift_available_many({ count: 0 })}`,
      ),
    );
    expect(
      within(footer).queryByRole('img', {
        name: m.builder_ui_shift_short_available(),
      }),
    ).toBeNull();
  });

  it('stays neutral on a past Cycle', async () => {
    // Past by the server's Cycle state; the board's last day lies ahead.
    getSchedule.mockResolvedValue({
      ...SCHEDULE,
      stage: 'assigning',
      cycle: { ...SCHEDULE.cycle, state: 'past' },
    });
    const footer = await footerOnBoard({ state: 'assigning', available: 0 });

    await waitFor(() =>
      expect(footer).toHaveTextContent(
        m.builder_ui_shift_available_many({ count: 0 }),
      ),
    );
    // Wait for the Cycle state too: the warning shows until it says past.
    await waitFor(() =>
      expect(
        within(footer).queryByRole('img', {
          name: m.builder_ui_shift_short_available(),
        }),
      ).toBeNull(),
    );
  });

  it('warns on a Cycle whose last day passed while the server still holds it open', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2031-01-15T12:00:00.000Z'));
    try {
      const footer = await footerOnBoard({ state: 'assigning', available: 0 });

      expect(
        await within(footer).findByRole('img', {
          name: m.builder_ui_shift_short_available(),
        }),
      ).toBeVisible();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Assign board route: a past Cycle', () => {
  it('says the Schedule is only for reference and offers only Ver respostas and Exportar', async () => {
    getSchedule.mockResolvedValue({
      ...SCHEDULE,
      stage: 'assigning',
      gapCount: 1,
      cycle: { ...SCHEDULE.cycle, state: 'past' },
    });
    getCycleAvailabilityStatus.mockResolvedValue(
      answersRead({ asked: 3, confirmed: 1 }),
    );
    getCycleBuilderData.mockResolvedValue({
      ...publishableBoard({ assignedVolunteerIds: [] }),
      affectedVolunteerCount: 2,
    });
    renderRoute({
      initialPath: '/app/schedules/ministry-1/cycle-1/assign',
      churchTimezone: 'UTC',
    });

    const header = await screen.findByTestId('cycle-builder-header');
    expect(
      await within(header).findByText(m.builder_header_past_lock()),
    ).toBeVisible();
    const bar = screen.getByTestId('cycle-builder-work-bar');
    expect(
      await within(bar).findByRole('button', {
        name: m.answers_view_roster(),
      }),
    ).toBeVisible();
    expect(
      within(bar).getByRole('button', { name: m.export_open() }),
    ).toBeVisible();
    for (const name of [
      m.builder_ui_publish(),
      m.builder_proposal_open(),
      m.builder_send_updates({ count: 2 }),
      m.answers_remind({ count: 2 }),
    ]) {
      expect(within(bar).queryByRole('button', { name })).toBeNull();
    }
  });

  it('shows no swap or unsent chips on a past Cycle, whatever is open or unsent', async () => {
    getSchedule.mockResolvedValue({
      ...SCHEDULE,
      stage: 'published',
      cycle: { ...SCHEDULE.cycle, state: 'past' },
    });
    getCycleBuilderData.mockResolvedValue({
      ...publishableBoard({
        assignedVolunteerIds: ['ana'],
        state: 'published',
      }),
      affectedVolunteerCount: 3,
    });
    listMinistrySwapRequests.mockResolvedValue({
      schedules: [{ requests: [swapRequest] }],
    });
    renderRoute({
      initialPath: '/app/schedules/ministry-1/cycle-1/assign',
      churchTimezone: 'UTC',
    });

    const header = await screen.findByTestId('cycle-builder-header');
    await within(header).findByText(m.builder_header_past_lock());
    await waitFor(() => expect(listMinistrySwapRequests).toHaveBeenCalled());
    expect(
      within(header).queryByTestId('cycle-builder-swap-request-count'),
    ).toBeNull();
    expect(
      within(header).queryByTestId('cycle-builder-unsent-count'),
    ).toBeNull();
  });

  it('shows no lock line while the Cycle is current', async () => {
    renderRoute({
      initialPath: '/app/schedules/ministry-1/cycle-1/assign',
      churchTimezone: 'UTC',
    });

    const header = await screen.findByTestId('cycle-builder-header');
    await waitFor(() => expect(getSchedule).toHaveBeenCalled());
    expect(within(header).queryByText(m.builder_header_past_lock())).toBeNull();
  });
});

describe('Assign board route: header badges', () => {
  it('shows no swap or unsent badge while there is nothing to say', async () => {
    renderRoute({
      initialPath: '/app/schedules/ministry-1/cycle-1/assign',
      churchTimezone: 'UTC',
    });

    const header = await screen.findByTestId('cycle-builder-header');
    expect(
      within(header).queryByText(m.builder_header_swap_requests()),
    ).toBeNull();
    expect(within(header).queryByText(m.builder_header_unsent())).toBeNull();
  });

  it('counts the open Swap requests on the Ver próximo button and the unsent volunteers as information', async () => {
    getCycleBuilderData.mockResolvedValue({
      ...publishableBoard({ assignedVolunteerIds: ['ana'] }),
      affectedVolunteerCount: 3,
    });
    listMinistrySwapRequests.mockResolvedValue({
      schedules: [
        {
          requests: [
            swapRequest,
            { ...swapRequest, id: 'request-2', assignmentId: 'assignment-2' },
          ],
        },
      ],
    });
    renderRoute({
      initialPath: '/app/schedules/ministry-1/cycle-1/assign',
      churchTimezone: 'UTC',
    });

    const header = await screen.findByTestId('cycle-builder-header');
    // A real button now (#1446): it steps through the open requests.
    const next = await within(header).findByRole('button', {
      name: new RegExp(m.swap_board_next()),
    });
    expect(next).toHaveTextContent(m.builder_header_swap_requests());
    expect(next).toHaveTextContent('2');
    expect(
      within(header).getByTestId('cycle-builder-unsent-count'),
    ).toHaveTextContent('3');
    expect(within(header).getByText(m.builder_header_unsent())).toBeVisible();
    expect(within(header).getAllByRole('button')).toEqual([next]);
    expect(within(header).queryByRole('link')).toBeNull();
  });
});

describe('Assign board route: swap request tags and balloon', () => {
  const anaRequest = {
    ...swapRequest,
    id: 'request-ana',
    assignmentId: 'assignment-ana',
    volunteerName: 'Ana Souza',
    note: 'Family trip that weekend',
    raisedAt: '2030-07-30T21:14:00.000Z',
  };
  const biaRequest = {
    ...swapRequest,
    id: 'request-bia',
    assignmentId: 'assignment-bia',
    volunteerName: 'Bia Lima',
    note: 'Hospital shift that day',
  };
  const soon = startsIn({ startTime: swapRequest.startsAt, timeZone: 'UTC' });
  const listWith = (...requests: object[]) =>
    listMinistrySwapRequests.mockResolvedValue({
      schedules: [{ cycleId: 'cycle-1', openCount: requests.length, requests }],
    });
  const openBoard = (query = '') => {
    getCycleBuilderData.mockResolvedValue(
      publishableBoard({
        assignedVolunteerIds: ['ana', 'bia'],
        state: 'published',
      }),
    );
    return renderRoute({
      initialPath: `/app/schedules/ministry-1/cycle-1/assign${query}`,
      churchTimezone: 'UTC',
    });
  };
  const balloon = () => screen.findByTestId('swap-request-balloon');
  const tagOf = (name: string) =>
    screen.findByRole('button', {
      name: m.swap_board_tag_label({ name, soon: soon ?? '' }),
    });

  beforeEach(() => {
    keepSwapRequest.mockResolvedValue(null);
    markSwapRequest.mockResolvedValue(null);
    unmarkSwapRequest.mockResolvedValue(null);
  });

  it('keeps focus in the balloon: Manter moves it to the message, Voltar back to Manter', async () => {
    listWith(anaRequest);
    const user = userEvent.setup();
    openBoard();

    await user.click(await tagOf('Ana Souza'));
    const opened = await balloon();
    await waitForDialogFocus();
    await user.click(
      within(opened).getByRole('button', {
        name: m.swap_board_keep_action({ name: 'Ana' }),
      }),
    );
    const dialog = screen.getByRole('dialog', {
      name: m.swap_board_keep_title({ name: 'Ana' }),
    });
    await waitFor(() =>
      expect(
        within(dialog).getByLabelText(
          m.swap_board_message_label({ name: 'Ana' }),
        ),
      ).toHaveFocus(),
    );

    await user.click(
      within(dialog).getByRole('button', { name: m.swap_board_back() }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole('button', {
          name: m.swap_board_keep_action({ name: 'Ana' }),
        }),
      ).toHaveFocus(),
    );
  });

  it('opens a deep-linked request in the sheet when the day filter hides its spot', async () => {
    listWith(anaRequest);
    const board = publishableBoard({
      assignedVolunteerIds: ['ana'],
      state: 'published',
    });
    const [onAnaDay] = board.events;
    const later = '2030-08-09T09:00:00.000Z';
    board.events.push({
      ...onAnaDay,
      event: { ...onAnaDay.event, id: 'event-2', start: later, end: later },
      eventTimeBlocks: [],
    });
    getCycleBuilderData.mockResolvedValue(board);
    renderRoute({
      initialPath:
        '/app/schedules/ministry-1/cycle-1/assign?days=2030-08-09&swapRequest=request-ana',
      churchTimezone: 'UTC',
    });

    const sheet = await screen.findByRole('dialog', {
      name: m.swap_board_title(),
    });
    expect(within(sheet).getByText('Ana Souza')).toBeVisible();
  });

  it('steps through the open requests in server order from Ver próximo, with the server count', async () => {
    // The server puts Bia first; the board never re-sorts.
    listWith(biaRequest, anaRequest);
    const user = userEvent.setup();
    openBoard();

    const next = await screen.findByRole('button', {
      name: new RegExp(m.swap_board_next()),
    });
    expect(next).toHaveTextContent(m.builder_header_swap_requests());
    expect(next).toHaveTextContent('2');
    await user.click(next);
    expect(within(await balloon()).getByText('Bia Lima')).toBeVisible();
    await user.click(next);
    await waitFor(async () =>
      expect(within(await balloon()).getByText('Ana Souza')).toBeVisible(),
    );
    await user.click(next);
    await waitFor(async () =>
      expect(within(await balloon()).getByText('Bia Lima')).toBeVisible(),
    );
  });

  it('opens the balloon from the tag with the facts, the reason and the earlier keep, scrolling only to the nearest edge', async () => {
    listWith({ ...anaRequest, earlierKeptAt: '2030-07-20T12:00:00.000Z' });
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
    const user = userEvent.setup();
    openBoard();

    await user.click(await tagOf('Ana Souza'));

    const opened = await balloon();
    expect(
      screen.getByRole('dialog', { name: m.swap_board_title() }),
    ).toBeVisible();
    expect(within(opened).getByText('Ana Souza')).toBeVisible();
    expect(
      within(opened).getByText(
        m.swap_board_spot({
          sector: 'Main',
          role: 'Greeter',
          event: 'Sunday Gathering',
        }),
      ),
    ).toBeVisible();
    expect(
      within(opened).getByText(
        m.swap_board_reason({ reason: 'Family trip that weekend' }),
      ),
    ).toBeVisible();
    expect(
      within(opened).getByText(
        m.swap_board_earlier_kept({
          date: formatInstantOf({
            value: '2030-07-20T12:00:00.000Z',
            timeZone: 'UTC',
          }),
        }),
      ),
    ).toBeVisible();
    expect(scroll).toHaveBeenCalledWith({
      block: 'nearest',
      inline: 'nearest',
    });
    for (const [options] of scroll.mock.calls) {
      expect(options).toEqual({ block: 'nearest', inline: 'nearest' });
    }
    // No "Atender" any more.
    expect(
      within(opened).queryByRole('button', { name: /Atender|Cover/ }),
    ).toBeNull();
  });

  it('traps focus in the balloon and returns it to the tag on close', async () => {
    listWith(anaRequest);
    const user = userEvent.setup();
    openBoard();

    const tag = await tagOf('Ana Souza');
    await user.click(tag);
    const dialog = await screen.findByRole('dialog', {
      name: m.swap_board_title(),
    });
    await waitFor(() =>
      expect(dialog).toContainElement(document.activeElement as HTMLElement),
    );
    for (let step = 0; step < 6; step += 1) {
      await user.tab();
      // Focus may land on base-ui's guard, which sends it back inside.
      await waitFor(() =>
        expect(dialog).toContainElement(document.activeElement as HTMLElement),
      );
    }
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(
        screen.queryByTestId('swap-request-balloon'),
      ).not.toBeInTheDocument(),
    );
    await waitFor(() => expect(tag).toHaveFocus());

    await user.click(tag);
    await user.click(
      within(
        await screen.findByRole('dialog', { name: m.swap_board_title() }),
      ).getByRole('button', { name: m.swap_board_close() }),
    );
    await waitFor(() => expect(tag).toHaveFocus());
  });

  it.each([
    {
      state: 'nobody looking',
      looking: undefined,
      hint: m.swap_board_mark_hint({ name: 'Ana' }),
      button: m.swap_board_mark(),
      pressed: false,
      call: markSwapRequest,
      // No `shared`: a fresh mark starts unshared, a takeover keeps the choice.
      body: [{}],
    },
    {
      state: 'the caller looking',
      looking: {
        name: 'Natália Viana',
        isMine: true,
        since: '2030-07-31T09:12:00.000Z',
        shared: false,
      },
      hint: m.swap_board_mark_hint_mine({ name: 'Ana' }),
      button: m.swap_board_mark_mine(),
      pressed: true,
      call: unmarkSwapRequest,
      body: [],
    },
    {
      state: 'the caller looking, shared',
      looking: {
        name: 'Natália Viana',
        isMine: true,
        since: '2030-07-31T09:12:00.000Z',
        shared: true,
      },
      hint: m.swap_board_mark_hint_mine_shared({ name: 'Ana' }),
      button: m.swap_board_mark_mine(),
      pressed: true,
      call: unmarkSwapRequest,
      body: [],
    },
    {
      state: 'another leader looking',
      looking: {
        name: 'Carlos Lima',
        isMine: false,
        since: '2030-07-31T09:12:00.000Z',
        shared: false,
      },
      hint: m.swap_board_mark_hint_other({
        name: 'Carlos Lima',
        since: formatInstantOf({
          value: '2030-07-31T09:12:00.000Z',
          timeZone: 'UTC',
        }),
      }),
      button: m.swap_board_mark_take_over(),
      pressed: false,
      call: markSwapRequest,
      body: [{}],
    },
    {
      state: 'another leader looking, shared',
      looking: {
        name: 'Carlos Lima',
        isMine: false,
        since: '2030-07-31T09:12:00.000Z',
        shared: true,
      },
      hint: m.swap_board_mark_hint_other_shared({
        name: 'Carlos Lima',
        since: formatInstantOf({
          value: '2030-07-31T09:12:00.000Z',
          timeZone: 'UTC',
        }),
        requester: 'Ana',
      }),
      // "Assumir" sends no `shared`: the server carries the choice over.
      button: m.swap_board_mark_take_over(),
      pressed: false,
      call: markSwapRequest,
      body: [{}],
    },
  ])('marks with $state: says so and sends the right call', async ({
    looking,
    hint,
    button,
    pressed,
    call,
    body,
  }) => {
    listWith({ ...anaRequest, looking });
    const user = userEvent.setup();
    openBoard();

    await user.click(await screen.findByTestId('swap-request-tag'));
    const opened = await balloon();
    expect(within(opened).getByText(hint)).toBeVisible();
    const mark = within(opened).getByRole('button', { name: button });
    expect(mark).toHaveAttribute('aria-pressed', String(pressed));
    const calls = listMinistrySwapRequests.mock.calls.length;
    await user.click(mark);

    await waitFor(() =>
      expect(call).toHaveBeenCalledWith('ministry-1', 'request-ana', ...body),
    );
    // The list is read again, so the tag and every leader's balloon follow the server.
    await waitFor(() =>
      expect(listMinistrySwapRequests.mock.calls.length).toBeGreaterThan(calls),
    );
  });

  it.each([
    { state: 'nobody looking', looking: undefined },
    {
      state: 'another leader looking',
      looking: {
        name: 'Carlos Lima',
        isMine: false,
        since: '2030-07-31T09:12:00.000Z',
        shared: true,
      },
    },
  ])('offers no sharing checkbox with $state', async ({ looking }) => {
    listWith({ ...anaRequest, looking });
    const user = userEvent.setup();
    openBoard();

    await user.click(await screen.findByTestId('swap-request-tag'));
    expect(within(await balloon()).queryByRole('checkbox')).toBeNull();
  });

  it.each([
    { shared: false, next: true },
    { shared: true, next: false },
  ])('lets the holder of a mark shared=$shared tick it to $next for the requester', async ({
    shared,
    next,
  }) => {
    listWith({
      ...anaRequest,
      looking: {
        name: 'Natália Viana',
        isMine: true,
        since: '2030-07-31T09:12:00.000Z',
        shared,
      },
    });
    const user = userEvent.setup();
    openBoard();

    await user.click(await screen.findByTestId('swap-request-tag'));
    const share = within(await balloon()).getByRole('checkbox', {
      name: m.swap_board_mark_share({ name: 'Ana' }),
    });
    expect(share).toHaveAttribute('aria-checked', String(shared));
    const calls = listMinistrySwapRequests.mock.calls.length;
    await user.click(share);

    await waitFor(() =>
      expect(markSwapRequest).toHaveBeenCalledWith(
        'ministry-1',
        'request-ana',
        {
          shared: next,
        },
      ),
    );
    expect(unmarkSwapRequest).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(listMinistrySwapRequests.mock.calls.length).toBeGreaterThan(calls),
    );
  });

  it('lets a ChurchAdmin holding the mark for a Ministry with no leader share it with the requester', async () => {
    // The board knows no roles: the server marks the ChurchAdmin's own mark as theirs.
    getSession.mockResolvedValue({ data: { user: { id: 'admin-1' } } });
    const adminMark = (shared: boolean) => ({
      ...anaRequest,
      looking: {
        name: 'Scheduling Admin',
        isMine: true,
        since: '2030-07-31T09:12:00.000Z',
        shared,
      },
    });
    listWith(adminMark(false));
    markSwapRequest.mockImplementation(async () => {
      listWith(adminMark(true));
      return null;
    });
    const user = userEvent.setup();
    openBoard();

    await user.click(await screen.findByTestId('swap-request-tag'));
    const opened = await balloon();
    expect(
      within(opened).getByText(m.swap_board_mark_hint_mine({ name: 'Ana' })),
    ).toBeVisible();
    const share = within(opened).getByRole('checkbox', {
      name: m.swap_board_mark_share({ name: 'Ana' }),
    });
    expect(share).toHaveAttribute('aria-checked', 'false');
    await user.click(share);

    await waitFor(() =>
      expect(markSwapRequest).toHaveBeenCalledWith(
        'ministry-1',
        'request-ana',
        { shared: true },
      ),
    );
    expect(markSwapRequest).toHaveBeenCalledTimes(1);
    expect(unmarkSwapRequest).not.toHaveBeenCalled();
    expect(
      await within(opened).findByText(
        m.swap_board_mark_hint_mine_shared({ name: 'Ana' }),
      ),
    ).toBeVisible();
    expect(share).toHaveAttribute('aria-checked', 'true');
  });

  it('keeps the requester on with a message from the Manter step', async () => {
    listWith(anaRequest);
    keepSwapRequest.mockResolvedValue({
      undoKey: 'undo-ana',
      endsAt: '2099-01-01T00:00:10.000Z',
    });
    const user = userEvent.setup();
    openBoard();

    await user.click(await tagOf('Ana Souza'));
    const opened = await balloon();
    // The balloon's initial focus lands a frame later; typing before it loses keystrokes.
    await waitForDialogFocus();
    await user.click(
      within(opened).getByRole('button', {
        name: m.swap_board_keep_action({ name: 'Ana' }),
      }),
    );
    const dialog = screen.getByRole('dialog', {
      name: m.swap_board_keep_title({ name: 'Ana' }),
    });
    expect(
      within(dialog).getByText(m.swap_board_keep_body({ name: 'Ana' })),
    ).toBeVisible();
    await user.type(
      within(dialog).getByLabelText(
        m.swap_board_message_label({ name: 'Ana' }),
      ),
      'We need you that day',
    );
    await user.click(
      within(dialog).getByRole('button', {
        name: m.swap_board_keep_action({ name: 'Ana' }),
      }),
    );

    await waitFor(() =>
      expect(keepSwapRequest).toHaveBeenCalledWith(
        'ministry-1',
        'request-ana',
        {
          reply: 'We need you that day',
        },
      ),
    );
    expect(toastSuccess).toHaveBeenCalledWith(
      m.swap_board_kept_toast({ name: 'Ana' }),
      expect.objectContaining({
        action: expect.objectContaining({ label: m.undo_toast_action() }),
      }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', {
          name: m.swap_board_keep_title({ name: 'Ana' }),
        }),
      ).toBeNull(),
    );
  });

  describe('Trocar and Só tirar', () => {
    const WINDOW = {
      undoKey: 'undo-cover',
      endsAt: '2099-01-01T00:00:10.000Z',
    };
    /** Ana alone on the spot; Carla holds the Role and is free. */
    const boardWithCarla = (assignedVolunteerIds: string[]) => {
      const board = publishableBoard({
        assignedVolunteerIds,
        state: 'published',
      });
      const [shift] = board.events[0]?.eventTimeBlocks[0]?.shifts ?? [];
      (board as { volunteers: object[] }).volunteers = [
        {
          volunteerId: 'carla',
          volunteerName: 'Carla Dias',
          qualifiedRoleIds: ['role-1'],
          ministryAccessLevel: 'volunteer',
        },
      ];
      (shift as { eligibleVolunteers: object[] }).eligibleVolunteers = [
        { volunteerId: 'carla', answerState: 'available', conflict: null },
      ];
      return board;
    };
    const coverDialog = async () => {
      const dialog = await screen.findByRole('dialog', {
        name: m.swap_board_cover_title({ name: 'Ana' }),
      });
      // Its initial focus lands a frame later; typing before it loses keystrokes.
      await waitForDialogFocus();
      return dialog;
    };
    const pickCarla = async (user: ReturnType<typeof userEvent.setup>) => {
      await openChipPicker(user);
      const picker = await screen.findByTestId('assignment-picker');
      await user.click(
        await within(picker).findByRole('button', { name: /Carla Dias/ }),
      );
    };
    async function startCovering(board = boardWithCarla(['ana'])) {
      listWith(anaRequest);
      getCycleBuilderData.mockResolvedValue(board);
      coverSwapRequest.mockResolvedValue(WINDOW);
      undoSwapRequest.mockResolvedValue(null);
      const user = userEvent.setup();
      renderRoute({
        initialPath: '/app/schedules/ministry-1/cycle-1/assign',
        churchTimezone: 'UTC',
      });
      await user.click(await tagOf('Ana Souza'));
      const opened = await balloon();
      await waitForDialogFocus();
      await user.click(
        within(opened).getByRole('button', {
          name: m.swap_board_cover_action({ name: 'Ana' }),
        }),
      );
      await screen.findByTestId('swap-request-strip');
      return user;
    }
    /** Carla free and ideal, Dani said she can't, Edu is double-booked elsewhere. */
    const rankedBoard = () => {
      const board = boardWithCarla(['ana']);
      const [shift] = board.events[0]?.eventTimeBlocks[0]?.shifts ?? [];
      const eligible = (shift as { eligibleVolunteers: object[] })
        .eligibleVolunteers;
      const volunteers = (board as { volunteers: object[] }).volunteers;
      const [carla] = volunteers;
      volunteers.push(
        { ...carla, volunteerId: 'dani', volunteerName: 'Dani Reis' },
        { ...carla, volunteerId: 'edu', volunteerName: 'Edu Prado' },
      );
      const base = eligible[0];
      eligible.push(
        {
          ...base,
          volunteerId: 'dani',
          answerState: 'unavailable',
        },
        {
          ...base,
          volunteerId: 'edu',
          conflict: {
            assignmentId: 'elsewhere',
            ministryName: 'Worship',
            eventTitle: 'Service',
            startTime: swapRequest.startsAt,
            endTime: swapRequest.endsAt,
          },
        },
      );
      return board;
    };
    /** The covered chip's own picker, opened from the chip as anywhere on the board. */
    async function openChipPicker(user: ReturnType<typeof userEvent.setup>) {
      await user.click(
        within(screen.getByTestId('cycle-assignment-assignment-ana')).getByRole(
          'button',
          { name: 'ana' },
        ),
      );
    }

    it('shrinks the balloon to a strip on the one outlined chip, and the cell picker chooses who comes in', async () => {
      await startCovering();
      await screen.findByTestId('swap-request-strip');

      const strip = await screen.findByTestId('swap-request-strip');
      expect(
        within(strip).getByText(
          m.swap_board_cover_strip_beside({ name: 'Ana' }),
        ),
      ).toBeVisible();
      expect(
        within(strip).getByRole('button', { name: m.swap_board_back() }),
      ).toBeVisible();
      expect(
        within(strip).getByRole('button', {
          name: m.swap_board_cover_only_remove(),
        }),
      ).toBeVisible();
      expect(screen.queryByTestId('swap-request-balloon')).toBeNull();
      const user = userEvent.setup();
      await openChipPicker(user);
      expect(
        await within(await screen.findByTestId('assignment-picker')).findByRole(
          'button',
          { name: /Carla Dias/ },
        ),
      ).toBeInTheDocument();
      // Only the cover takes Ana off: the picker offers no bare removal while covering.
      expect(
        within(screen.getByTestId('assignment-picker')).queryByRole('button', {
          name: m.builder_ui_unassign(),
        }),
      ).toBeNull();
      // One outline: the chip being covered, not the cell's focus too.
      expect(
        screen.getByTestId('cycle-assignment-assignment-ana'),
      ).toHaveAttribute('data-covering', 'true');
      expect(document.querySelectorAll('[data-covering]')).toHaveLength(1);
      expect(
        screen.getByTestId('cycle-requirement-focus-requirement-1'),
      ).toHaveAttribute('aria-pressed', 'false');
    });

    it('points the strip to the list below the board where the rail stacks under it', async () => {
      // Wide enough for the balloon, too narrow for the rail beside the board.
      const media = vi.spyOn(window, 'matchMedia');
      onTestFinished(() => media.mockRestore());
      media.mockImplementation(
        (query: string) =>
          ({
            matches: query !== XL_MEDIA_QUERY,
            media: query,
            onchange: null,
            addListener: () => {},
            removeListener: () => {},
            addEventListener: () => {},
            removeEventListener: () => {},
            dispatchEvent: () => false,
          }) as MediaQueryList,
      );
      await startCovering();

      expect(
        within(await screen.findByTestId('swap-request-strip')).getByText(
          m.swap_board_cover_strip_below({ name: 'Ana' }),
        ),
      ).toBeVisible();
    });

    it('returns focus to Trocar when the strip goes back to the request', async () => {
      const user = await startCovering();
      const strip = await screen.findByTestId('swap-request-strip');

      await user.click(
        within(strip).getByRole('button', { name: m.swap_board_back() }),
      );
      await waitFor(() =>
        expect(
          screen.getByRole('button', {
            name: m.swap_board_cover_action({ name: 'Ana' }),
          }),
        ).toHaveFocus(),
      );
    });

    it('shows the reason on up to two lines in the confirm, where the leader decides', async () => {
      const user = await startCovering();
      await pickCarla(user);

      const reason = within(await coverDialog()).getByText(
        m.swap_board_reason({ reason: anaRequest.note ?? '' }),
      );
      expect(reason).toHaveClass('line-clamp-2');
      expect(reason).not.toHaveClass('truncate');
    });

    it('confirms a pick from the cell picker, keeping both messages across steps, then Desfazer reopens the request', async () => {
      const user = await startCovering();
      await pickCarla(user);

      let dialog = await coverDialog();
      const when = formatInstantRangeOf({
        start: anaRequest.startsAt,
        end: anaRequest.endsAt,
        timeZone: 'UTC',
      });
      expect(
        within(dialog).getByText(
          m.swap_board_cover_replace({
            name: 'Ana',
            replacement: 'Carla',
            role: 'Greeter',
            when,
          }),
        ),
      ).toBeVisible();
      expect(
        within(dialog).getByText(
          m.swap_board_cover_notice_both({ name: 'Ana', replacement: 'Carla' }),
        ),
      ).toBeVisible();
      await user.type(
        within(dialog).getByLabelText(
          m.swap_board_message_label({ name: 'Ana' }),
        ),
        'Boa viagem',
      );
      await user.type(
        within(dialog).getByLabelText(
          m.swap_board_message_label({ name: 'Carla' }),
        ),
        'Obrigada',
      );
      await user.click(
        within(dialog).getByRole('button', {
          name: m.swap_board_cover_pick_other(),
        }),
      );
      await pickCarla(user);
      dialog = await coverDialog();
      expect(
        within(dialog).getByLabelText(
          m.swap_board_message_label({ name: 'Ana' }),
        ),
      ).toHaveValue('Boa viagem');
      expect(
        within(dialog).getByLabelText(
          m.swap_board_message_label({ name: 'Carla' }),
        ),
      ).toHaveValue('Obrigada');
      await user.click(
        within(dialog).getByRole('button', {
          name: m.swap_board_cover_confirm(),
        }),
      );

      await waitFor(() =>
        expect(coverSwapRequest).toHaveBeenCalledExactlyOnceWith(
          'ministry-1',
          'request-ana',
          {
            replacementVolunteerId: 'carla',
            reply: 'Boa viagem',
            placedMessage: 'Obrigada',
          },
        ),
      );
      await waitFor(() => expect(toastSuccess).toHaveBeenCalledOnce());
      const [message, options] = toastSuccess.mock.calls[0] as [
        string,
        { action: { label: string; onClick: () => void } },
      ];
      expect(message).toBe(
        m.swap_board_covered_toast({ name: 'Ana', replacement: 'Carla' }),
      );
      expect(options.action.label).toBe(m.undo_toast_action());
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      await act(async () => options.action.onClick());

      expect(undoSwapRequest).toHaveBeenCalledExactlyOnceWith(
        'ministry-1',
        'request-ana',
        { undoKey: 'undo-cover' },
      );
      expect(await balloon()).toBeVisible();
    });

    it('Só tirar confirms that the spot stays open, then shows a dashed Vaga aberta', async () => {
      const user = await startCovering();
      const strip = await screen.findByTestId('swap-request-strip');
      await user.click(
        within(strip).getByRole('button', {
          name: m.swap_board_cover_only_remove(),
        }),
      );

      const dialog = await coverDialog();
      expect(
        within(dialog).getByText(
          m.swap_board_cover_notice_one({ name: 'Ana' }),
        ),
      ).toBeVisible();
      expect(
        within(dialog).queryByRole('button', {
          name: m.swap_board_cover_pick_other(),
        }),
      ).toBeNull();
      getCycleBuilderData.mockResolvedValue(boardWithCarla([]));
      await user.click(
        within(dialog).getByRole('button', {
          name: m.swap_board_cover_confirm(),
        }),
      );

      await waitFor(() =>
        expect(coverSwapRequest).toHaveBeenCalledExactlyOnceWith(
          'ministry-1',
          'request-ana',
          {
            replacementVolunteerId: undefined,
            reply: undefined,
            placedMessage: undefined,
          },
        ),
      );
      expect(toastSuccess).toHaveBeenCalledWith(
        m.swap_board_removed_toast({ name: 'Ana' }),
        expect.anything(),
      );
      expect(await screen.findByTestId('cycle-open-spot')).toHaveTextContent(
        m.swap_board_open_spot(),
      );
    });

    describe('the rail ranks who takes the spot', () => {
      const rail = () => screen.getByTestId('volunteer-pool');
      const coverFromRail = () => startCovering(rankedBoard());

      it('Trocar turns the rail into "Quem entra no lugar de X?" with the spot, best first and focused', async () => {
        await coverFromRail();

        expect(
          await within(rail()).findByRole('heading', {
            name: m.swap_board_rail_title({ name: 'Ana' }),
          }),
        ).toBeVisible();
        expect(
          within(rail()).getByText(
            m.swap_board_spot({
              sector: anaRequest.sectorName,
              role: anaRequest.roleName,
              event: anaRequest.eventTitle,
            }),
          ),
        ).toBeVisible();
        expect(
          within(rail()).getByRole('button', {
            name: m.swap_board_rail_back(),
          }),
        ).toBeVisible();
        const picks = within(rail()).getAllByTestId('volunteer-pick-me');
        // Best first; Edu, double-booked, cannot be chosen at all.
        expect(picks.map((pick) => pick.getAttribute('aria-label'))).toEqual([
          m.builder_ui_pick_me_person({ name: 'Carla Dias' }),
          m.builder_ui_pick_me_person_explanation({
            name: 'Dani Reis',
            explanation: m.builder_unavailable_confirmation_required(),
          }),
        ]);
        expect(picks[0]).toHaveTextContent(m.builder_ui_pick_me());
        expect(
          within(rail()).getByTestId('volunteer-ideal-badge'),
        ).toBeVisible();
        expect(
          within(rail()).queryByTestId('volunteer-select-shift'),
        ).toBeNull();
        await waitFor(() => expect(picks[0]).toHaveFocus());
      });

      it('Trocar brings the list heading into view only as far as needed, and focuses its best candidate', async () => {
        const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
        await coverFromRail();

        const best = await within(rail()).findByRole('button', {
          name: m.builder_ui_pick_me_person({ name: 'Carla Dias' }),
        });
        await waitFor(() => expect(best).toHaveFocus());
        expect(scroll.mock.contexts).toContain(
          within(rail()).getByTestId('swap-request-rail'),
        );
        expect(
          scroll.mock.calls[
            scroll.mock.contexts.indexOf(
              within(rail()).getByTestId('swap-request-rail'),
            )
          ],
        ).toEqual([{ block: 'nearest' }]);
      });

      it('names the list by its question while covering, so entering it says whose spot it is', async () => {
        const user = await coverFromRail();

        expect(
          await screen.findByRole('complementary', {
            name: m.swap_board_rail_title({ name: 'Ana' }),
          }),
        ).toBe(rail());
        await user.click(
          within(rail()).getByRole('button', {
            name: m.swap_board_rail_back(),
          }),
        );
        await waitFor(() =>
          expect(rail()).not.toHaveAttribute('aria-labelledby'),
        );
      });

      it('Escolher leads to the same confirm and cover as the cell picker', async () => {
        const user = await coverFromRail();
        await user.click(
          await within(rail()).findByRole('button', {
            name: m.builder_ui_pick_me_person({ name: 'Carla Dias' }),
          }),
        );

        const dialog = await coverDialog();
        await user.click(
          within(dialog).getByRole('button', {
            name: m.swap_board_cover_confirm(),
          }),
        );
        await waitFor(() =>
          expect(coverSwapRequest).toHaveBeenCalledExactlyOnceWith(
            'ministry-1',
            'request-ana',
            {
              replacementVolunteerId: 'carla',
              reply: undefined,
              placedMessage: undefined,
            },
          ),
        );
        expect(toastSuccess).toHaveBeenCalledWith(
          m.swap_board_covered_toast({ name: 'Ana', replacement: 'Carla' }),
          expect.anything(),
        );
      });

      it('warns before choosing someone who marked the Shift unavailable', async () => {
        const user = await coverFromRail();
        await user.click(
          await within(rail()).findByRole('button', {
            name: m.builder_ui_pick_me_person_explanation({
              name: 'Dani Reis',
              explanation: m.builder_unavailable_confirmation_required(),
            }),
          }),
        );

        const warning = await screen.findByRole('alertdialog', {
          name: new RegExp(m.builder_unavailable_confirm_title()),
        });
        await user.click(
          within(warning).getByRole('button', {
            name: m.builder_unavailable_confirm_action(),
          }),
        );
        const dialog = await coverDialog();
        expect(
          within(dialog).getByText(
            m.swap_board_cover_notice_both({
              name: 'Ana',
              replacement: 'Dani',
            }),
          ),
        ).toBeVisible();
      });

      it('Voltar ao pedido and Esc from the list return to the request', async () => {
        const user = await coverFromRail();
        await user.click(
          await within(rail()).findByRole('button', {
            name: m.swap_board_rail_back(),
          }),
        );
        expect(await balloon()).toBeVisible();
        expect(
          within(rail()).queryByRole('heading', {
            name: m.swap_board_rail_title({ name: 'Ana' }),
          }),
        ).toBeNull();

        await user.click(
          within(await balloon()).getByRole('button', {
            name: m.swap_board_cover_action({ name: 'Ana' }),
          }),
        );
        const best = await within(rail()).findByRole('button', {
          name: m.builder_ui_pick_me_person({ name: 'Carla Dias' }),
        });
        await waitFor(() => expect(best).toHaveFocus());
        await user.keyboard('{Escape}');
        expect(await balloon()).toBeVisible();
      });
    });

    it('Esc while covering returns to the request', async () => {
      const user = await startCovering();
      await screen.findByTestId('swap-request-strip');

      await user.click(
        within(screen.getByTestId('swap-request-strip')).getByText(
          m.swap_board_cover_strip_beside({ name: 'Ana' }),
        ),
      );
      await user.keyboard('{Escape}');

      expect(await balloon()).toBeVisible();
      expect(screen.queryByTestId('swap-request-strip')).toBeNull();
    });

    describe('on a phone, the whole flow runs in a bottom sheet', () => {
      beforeEach(() => {
        // Phone width: every min-width query fails, every max-width one holds.
        vi.spyOn(window, 'matchMedia').mockImplementation(
          (query: string) =>
            ({
              matches: query.includes('max-width'),
              media: query,
              onchange: null,
              addListener: () => {},
              removeListener: () => {},
              addEventListener: () => {},
              removeEventListener: () => {},
              dispatchEvent: () => false,
            }) as MediaQueryList,
        );
      });
      afterEach(() => vi.mocked(window.matchMedia).mockRestore());

      const sheet = (name = m.swap_board_title()) =>
        screen.findByRole('dialog', { name });
      async function openSheet(board = rankedBoard()) {
        listWith(anaRequest);
        getCycleBuilderData.mockResolvedValue(board);
        coverSwapRequest.mockResolvedValue(WINDOW);
        keepSwapRequest.mockResolvedValue(WINDOW);
        const user = userEvent.setup();
        renderRoute({
          initialPath: '/app/schedules/ministry-1/cycle-1/assign',
          churchTimezone: 'UTC',
        });
        const tag = await tagOf('Ana Souza');
        await user.click(tag);
        const opened = await sheet();
        await waitForDialogFocus();
        return { user, tag, opened };
      }
      async function coverInSheet() {
        const { user, opened } = await openSheet();
        await user.click(
          within(opened).getByRole('button', {
            name: m.swap_board_cover_action({ name: 'Ana' }),
          }),
        );
        // While covering, the sheet is titled as the cover it makes.
        return {
          user,
          opened: await sheet(m.swap_board_cover_title({ name: 'Ana' })),
        };
      }

      it('opens from a 44px tag, and focus returns to the tag when it closes', async () => {
        const { user, tag, opened } = await openSheet();

        expect(tag).toHaveClass('min-h-11');
        // 14px text in the sheet, the small print included.
        expect(
          within(opened).getByText(m.swap_board_mark_hint({ name: 'Ana' })),
        ).toHaveClass('text-sm');
        expect(within(opened).getByText('Ana Souza')).toBeVisible();
        expect(screen.queryByTestId('swap-request-outcome-balloon')).toBeNull();
        for (const name of [
          m.swap_board_keep_action({ name: 'Ana' }),
          m.swap_board_cover_action({ name: 'Ana' }),
          m.swap_board_mark(),
        ])
          expect(within(opened).getByRole('button', { name })).toHaveClass(
            'h-11',
          );
        await user.click(
          within(opened).getByRole('button', { name: m.shell_close() }),
        );
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        await waitFor(() => expect(tag).toHaveFocus());
      });

      it('says "Disse que não pode" on an unavailable candidate in the sheet', async () => {
        const { opened } = await coverInSheet();

        expect(
          await within(opened).findByText(m.swap_board_said_cannot()),
        ).toBeVisible();
        expect(
          within(opened).queryByText(m.builder_state_unavailable()),
        ).toBeNull();
      });

      it('Trocar lists the ranked candidates inside the sheet, and Escolher confirms and covers', async () => {
        const { user, opened } = await coverInSheet();

        expect(
          within(opened).getByRole('heading', {
            name: m.swap_board_rail_title({ name: 'Ana' }),
          }),
        ).toBeVisible();
        const picks = within(opened).getAllByTestId('volunteer-pick-me');
        // Best first, Dani flagged, Edu double-booked and not offered.
        expect(picks.map((pick) => pick.getAttribute('aria-label'))).toEqual([
          m.builder_ui_pick_me_person({ name: 'Carla Dias' }),
          m.builder_ui_pick_me_person_explanation({
            name: 'Dani Reis',
            explanation: m.builder_unavailable_confirmation_required(),
          }),
        ]);
        expect(
          within(opened).getByTestId('volunteer-ideal-badge'),
        ).toBeVisible();
        for (const pick of picks) expect(pick).toHaveClass('h-11');
        // No list far below: the board's own rail is the one in the sheet.
        expect(screen.getAllByTestId('volunteer-pool')).toHaveLength(1);
        await waitFor(() => expect(picks[0]).toHaveFocus());

        await user.click(picks[0] as HTMLElement);
        const confirm = await sheet(m.swap_board_cover_title({ name: 'Ana' }));
        await waitForDialogFocus();
        await user.type(
          within(confirm).getByLabelText(
            m.swap_board_message_label({ name: 'Ana' }),
          ),
          'Boa viagem',
        );
        await user.click(
          within(confirm).getByRole('button', {
            name: m.swap_board_cover_pick_other(),
          }),
        );
        await user.click(
          await within(
            await sheet(m.swap_board_cover_title({ name: 'Ana' })),
          ).findByRole('button', {
            name: m.builder_ui_pick_me_person({ name: 'Carla Dias' }),
          }),
        );
        const again = await sheet(m.swap_board_cover_title({ name: 'Ana' }));
        expect(
          within(again).getByLabelText(
            m.swap_board_message_label({ name: 'Ana' }),
          ),
        ).toHaveValue('Boa viagem');
        await user.click(
          within(again).getByRole('button', {
            name: m.swap_board_cover_confirm(),
          }),
        );

        await waitFor(() =>
          expect(coverSwapRequest).toHaveBeenCalledExactlyOnceWith(
            'ministry-1',
            'request-ana',
            {
              replacementVolunteerId: 'carla',
              reply: 'Boa viagem',
              placedMessage: undefined,
            },
          ),
        );
        expect(toastSuccess).toHaveBeenCalledWith(
          m.swap_board_covered_toast({ name: 'Ana', replacement: 'Carla' }),
          expect.objectContaining({
            action: expect.objectContaining({ label: m.undo_toast_action() }),
          }),
        );
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      });

      it('Só tirar inside the sheet leaves the spot open', async () => {
        const { user, opened } = await coverInSheet();
        const onlyRemove = within(opened).getByRole('button', {
          name: m.swap_board_cover_only_remove(),
        });
        expect(onlyRemove).toHaveClass('h-11');
        await user.click(onlyRemove);

        const confirm = await sheet(m.swap_board_cover_title({ name: 'Ana' }));
        expect(
          within(confirm).getByText(
            m.swap_board_cover_notice_one({ name: 'Ana' }),
          ),
        ).toBeVisible();
        await user.click(
          within(confirm).getByRole('button', {
            name: m.swap_board_cover_confirm(),
          }),
        );
        await waitFor(() =>
          expect(coverSwapRequest).toHaveBeenCalledExactlyOnceWith(
            'ministry-1',
            'request-ana',
            {
              replacementVolunteerId: undefined,
              reply: undefined,
              placedMessage: undefined,
            },
          ),
        );
        expect(toastSuccess).toHaveBeenCalledWith(
          m.swap_board_removed_toast({ name: 'Ana' }),
          expect.anything(),
        );
      });

      it('Voltar ao pedido from the list returns to the request in the sheet', async () => {
        const { user, opened } = await coverInSheet();
        await user.click(
          within(opened).getByRole('button', {
            name: m.swap_board_rail_back(),
          }),
        );
        expect(
          within(await sheet()).getByRole('button', {
            name: m.swap_board_cover_action({ name: 'Ana' }),
          }),
        ).toBeVisible();
        expect(
          screen.queryByRole('heading', {
            name: m.swap_board_rail_title({ name: 'Ana' }),
          }),
        ).toBeNull();
      });

      it('Manter keeps the requester on from the sheet', async () => {
        const { user, opened } = await openSheet();
        await user.click(
          within(opened).getByRole('button', {
            name: m.swap_board_keep_action({ name: 'Ana' }),
          }),
        );
        const keep = await sheet(m.swap_board_keep_title({ name: 'Ana' }));
        // Focus moves into the new step rather than dropping to the page.
        await waitFor(() =>
          expect(
            within(keep).getByLabelText(
              m.swap_board_message_label({ name: 'Ana' }),
            ),
          ).toHaveFocus(),
        );
        await user.click(
          within(keep).getByRole('button', {
            name: m.swap_board_keep_action({ name: 'Ana' }),
          }),
        );
        await waitFor(() =>
          expect(keepSwapRequest).toHaveBeenCalledExactlyOnceWith(
            'ministry-1',
            'request-ana',
            { reply: undefined },
          ),
        );
        expect(toastSuccess).toHaveBeenCalledWith(
          m.swap_board_kept_toast({ name: 'Ana' }),
          expect.anything(),
        );
      });

      it('shows a resolved request read-only in the sheet', async () => {
        listWith();
        getMinistrySwapRequest.mockResolvedValue({
          ...anaRequest,
          status: 'kept',
          shiftId: 'shift-1',
          roleId: 'role-1',
          sectorId: 'sector-1',
          resolvedBy: 'Paula Lima',
          resolvedAt: '2030-08-01T12:00:00.000Z',
        });
        openBoard('?swapRequest=request-ana');

        const shown = await screen.findByTestId('swap-request-outcome');
        expect(
          screen.getByTestId('swap-request-outcome-sheet'),
        ).toContainElement(shown);
        expect(
          within(shown).getByText(m.swap_board_outcome_kept()),
        ).toBeVisible();
        expect(
          within(shown).queryByRole('button', {
            name: m.swap_board_keep_action({ name: 'Ana' }),
          }),
        ).toBeNull();
      });
    });
  });

  describe('read-only outcome', () => {
    /** Ana's request, covered by Carla, read through the read-one endpoint. */
    const outcome = {
      ...anaRequest,
      status: 'covered',
      shiftId: 'shift-1',
      roleId: 'role-1',
      sectorId: 'sector-1',
      coveredBy: 'Carla Dias',
      resolvedBy: 'Paula Lima',
      resolvedAt: '2030-08-01T12:00:00.000Z',
      reply: 'Boa viagem',
      placedMessage: 'Obrigada por cobrir',
    };
    const outcomeOf = () => screen.findByTestId('swap-request-outcome');
    const expectNoActions = (within_: HTMLElement) => {
      for (const name of [
        m.swap_board_keep_action({ name: 'Ana' }),
        m.swap_board_cover_action({ name: 'Ana' }),
        m.swap_board_mark(),
      ])
        expect(within(within_).queryByRole('button', { name })).toBeNull();
    };

    it('shows a resolved request in the sheet when the day filter hides its spot', async () => {
      listWith(biaRequest);
      getMinistrySwapRequest.mockResolvedValue(outcome);
      const board = publishableBoard({
        assignedVolunteerIds: ['ana', 'bia'],
        state: 'published',
      });
      const [onSpotDay] = board.events;
      const later = '2030-08-09T09:00:00.000Z';
      board.events.push({
        ...onSpotDay,
        event: { ...onSpotDay.event, id: 'event-2', start: later, end: later },
        eventTimeBlocks: [],
      });
      getCycleBuilderData.mockResolvedValue(board);
      renderRoute({
        initialPath:
          '/app/schedules/ministry-1/cycle-1/assign?days=2030-08-09&swapRequest=request-ana',
        churchTimezone: 'UTC',
      });

      const shown = await outcomeOf();
      expect(screen.getByTestId('swap-request-outcome-sheet')).toContainElement(
        shown,
      );
    });

    it('shows a resolved request from the alert deep link read-only, anchored on its spot', async () => {
      listWith(biaRequest);
      getMinistrySwapRequest.mockResolvedValue(outcome);
      const { router } = openBoard('?swapRequest=request-ana');

      const shown = await outcomeOf();
      expect(getMinistrySwapRequest).toHaveBeenCalledWith(
        'ministry-1',
        'request-ana',
      );
      expect(
        screen.getByTestId('swap-request-outcome-balloon'),
      ).toContainElement(shown);
      expect(within(shown).getByText('Ana Souza')).toBeVisible();
      expect(
        within(shown).getByText(
          m.swap_board_outcome_covered({ name: 'Carla Dias' }),
        ),
      ).toBeVisible();
      expect(
        within(shown).getByText(
          m.swap_board_outcome_by({
            name: 'Paula Lima',
            when: formatInstantOf({
              value: outcome.resolvedAt,
              timeZone: 'UTC',
            }),
          }),
        ),
      ).toBeVisible();
      expect(
        within(shown).getByText(
          m.swap_board_reason({ reason: 'Family trip that weekend' }),
        ),
      ).toBeVisible();
      expect(
        within(shown).getByText(
          m.swap_board_outcome_message({
            name: 'Ana',
            message: 'Boa viagem',
          }),
        ),
      ).toBeVisible();
      expect(
        within(shown).getByText(
          m.swap_board_outcome_message({
            name: 'Carla',
            message: 'Obrigada por cobrir',
          }),
        ),
      ).toBeVisible();
      expectNoActions(shown);
      expect(toastError).not.toHaveBeenCalled();
      await waitFor(() => expect(router.state.location.search).toEqual({}));
    });

    it.each([
      [
        'left open',
        { coveredBy: undefined },
        () => m.swap_board_outcome_left_open(),
      ],
      ['kept', { status: 'kept' }, () => m.swap_board_outcome_kept()],
      [
        'withdrawn',
        { status: 'withdrawn', resolvedBy: 'Ana Souza' },
        () => m.swap_board_outcome_withdrawn(),
      ],
      [
        'expired',
        { status: 'expired', resolvedBy: undefined, resolvedAt: undefined },
        () => m.swap_board_outcome_expired(),
      ],
    ] as const)('says plainly when it was %s', async (_case, patch, line) => {
      listWith();
      getMinistrySwapRequest.mockResolvedValue({ ...outcome, ...patch });
      openBoard('?swapRequest=request-ana');

      const shown = await outcomeOf();
      expect(within(shown).getByText(line())).toBeVisible();
      expectNoActions(shown);
    });

    it('falls back to a dialog when the spot is not on the board', async () => {
      listWith();
      getMinistrySwapRequest.mockResolvedValue({
        ...outcome,
        shiftId: 'shift-gone',
      });
      openBoard('?swapRequest=request-ana');

      const dialog = await screen.findByTestId('swap-request-outcome-sheet');
      expect(dialog).toContainElement(await outcomeOf());
      expect(
        within(dialog).getByText(
          m.swap_board_outcome_covered({ name: 'Carla Dias' }),
        ),
      ).toBeVisible();
      expect(screen.queryByTestId('swap-request-outcome-balloon')).toBeNull();
    });

    it('shows the outcome when Manter answers 409 because someone else resolved it', async () => {
      listWith(anaRequest);
      keepSwapRequest.mockRejectedValue(
        new AxiosError('Conflict', undefined, undefined, undefined, {
          status: 409,
        } as AxiosResponse),
      );
      getMinistrySwapRequest.mockResolvedValue({
        ...outcome,
        status: 'kept',
        reply: 'Já falei com ela',
      });
      const user = userEvent.setup();
      openBoard();

      await user.click(await tagOf('Ana Souza'));
      const opened = await balloon();
      await waitForDialogFocus();
      await user.click(
        within(opened).getByRole('button', {
          name: m.swap_board_keep_action({ name: 'Ana' }),
        }),
      );
      const dialog = screen.getByRole('dialog', {
        name: m.swap_board_keep_title({ name: 'Ana' }),
      });
      await user.click(
        within(dialog).getByRole('button', {
          name: m.swap_board_keep_action({ name: 'Ana' }),
        }),
      );

      const shown = await outcomeOf();
      expect(
        within(shown).getByText(m.swap_board_outcome_kept()),
      ).toBeVisible();
      expect(
        within(shown).getByText(
          m.swap_board_outcome_message({
            name: 'Ana',
            message: 'Já falei com ela',
          }),
        ),
      ).toBeVisible();
      expectNoActions(shown);
      expect(toastError).not.toHaveBeenCalled();
    });
  });

  it('opens the alert deep link with the balloon anchored on its Assignment', async () => {
    listWith(biaRequest, anaRequest);
    const { router } = openBoard('?swapRequest=request-ana');

    const opened = await balloon();
    expect(within(opened).getByText('Ana Souza')).toBeVisible();
    expect(
      screen.getByRole('dialog', { name: m.swap_board_title() }),
    ).toBeVisible();
    expect(toastError).not.toHaveBeenCalled();
    await waitFor(() => expect(router.state.location.search).toEqual({}));
  });
});

/** One Volunteer, free and holding the Role, that every Shift on the board could take. */
function eligibleEverywhere(board: ReturnType<typeof twoShiftBoard>) {
  (board as { volunteers: object[] }).volunteers = [
    {
      volunteerId: 'volunteer-1',
      volunteerName: 'Volunteer One',
      qualifiedRoleIds: ['role-1'],
      ministryAccessLevel: 'volunteer',
    },
  ];
  for (const shift of board.events[0].eventTimeBlocks[0].shifts)
    (shift as { eligibleVolunteers: object[] }).eligibleVolunteers = [
      { volunteerId: 'volunteer-1', answerState: 'available', conflict: null },
    ];
  return board;
}

/** publishableBoard with a second Shift beside the first, each asking for one person. */
function twoShiftBoard({ assignedVolunteerIds }: PublishableBoardInput) {
  const board = publishableBoard({ assignedVolunteerIds });
  const block = board.events[0].eventTimeBlocks[0];
  block.shifts.push({
    shift: {
      id: 'shift-2',
      startTime: '2030-08-02T11:00:00.000Z',
      endTime: '2030-08-02T13:00:00.000Z',
    },
    requirements: [
      {
        id: 'requirement-2',
        roleId: 'role-1',
        sectorId: 'sector-1',
        sectorName: 'Main',
        peopleNeeded: 1,
      },
    ],
    assignments: [],
    eligibleVolunteers: [],
  });
  return board;
}

describe('Assign board route: rendering and reads', () => {
  it('re-renders only the cells of the Shift a refetch changed', async () => {
    getCycleBuilderData.mockResolvedValue(
      twoShiftBoard({ assignedVolunteerIds: [] }),
    );
    renderRoute({
      initialPath: '/app/schedules/ministry-1/cycle-1/assign',
      churchTimezone: 'UTC',
    });
    await screen.findByTestId('cycle-requirement-requirement-2');
    const roleButtons = vi.spyOn(cellParts, 'RoleFocusButton');
    getCycleBuilderData.mockResolvedValue(
      twoShiftBoard({ assignedVolunteerIds: ['volunteer-1'] }),
    );

    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await waitFor(() =>
      expect(
        screen.getByTestId('cycle-assignment-assignment-volunteer-1'),
      ).toBeVisible(),
    );
    focusManager.setFocused(undefined);

    expect(
      new Set(
        roleButtons.mock.calls.map(([props]) => props.shiftRequirementId),
      ),
    ).toEqual(new Set(['requirement-1']));
  });

  it('re-renders only the written Shift when its Volunteer could serve elsewhere too', async () => {
    getCycleBuilderData.mockResolvedValue(
      eligibleEverywhere(twoShiftBoard({ assignedVolunteerIds: [] })),
    );
    renderRoute({
      initialPath: '/app/schedules/ministry-1/cycle-1/assign',
      churchTimezone: 'UTC',
    });
    await screen.findByTestId('cycle-requirement-requirement-2');
    const roleButtons = vi.spyOn(cellParts, 'RoleFocusButton');
    roleButtons.mockClear();
    getCycleBuilderData.mockResolvedValue(
      eligibleEverywhere(
        twoShiftBoard({ assignedVolunteerIds: ['volunteer-1'] }),
      ),
    );

    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await waitFor(() =>
      expect(
        screen.getByTestId('cycle-assignment-assignment-volunteer-1'),
      ).toBeVisible(),
    );
    focusManager.setFocused(undefined);

    expect(
      new Set(
        roleButtons.mock.calls.map(([props]) => props.shiftRequirementId),
      ),
    ).toEqual(new Set(['requirement-1']));
  });

  it("ranks a picker's people only when that picker opens", async () => {
    const ranked = vi.spyOn(assignmentIndex, 'candidates');
    const recommended = vi.spyOn(assignmentIndex, 'recommendations');
    // Every ranking weighs each person's fit; calls inside one module escape a spy, this does not.
    const fits = vi.spyOn(fitUtils, 'shiftRoleFitForEligibleVolunteer');
    getCycleBuilderData.mockResolvedValue(
      eligibleEverywhere(twoShiftBoard({ assignedVolunteerIds: [] })),
    );
    const user = userEvent.setup();
    renderRoute({
      initialPath: '/app/schedules/ministry-1/cycle-1/assign',
      churchTimezone: 'UTC',
    });
    const cell = await screen.findByTestId('cycle-requirement-requirement-2');
    expect(fits).not.toHaveBeenCalled();

    await user.click(
      within(cell).getByRole('button', { name: m.builder_ui_add() }),
    );

    const picker = await screen.findByTestId('assignment-picker');
    expect(
      within(picker).getByRole('button', { name: /Volunteer One/ }),
    ).toBeVisible();
    expect(fits).toHaveBeenCalled();
    expect(
      new Set(ranked.mock.calls.map(([input]) => input.shift.shiftId)),
    ).toEqual(new Set(['shift-2']));
    expect(
      new Set(recommended.mock.calls.map(([input]) => input.shift.shiftId)),
    ).toEqual(new Set(['shift-2']));
  });

  it('reads the Schedule summary once when the board opens', async () => {
    getCycleBuilderData.mockResolvedValue(
      publishableBoard({ assignedVolunteerIds: [] }),
    );
    renderRoute({
      initialPath: '/app/schedules/ministry-1/cycle-1/assign',
      churchTimezone: 'UTC',
    });

    // Publicar and Exportar read the summary the route already holds.
    expect(
      await screen.findByRole('button', { name: m.builder_ui_publish() }),
    ).toBeVisible();
    await screen.findByRole('button', { name: m.export_open() });
    expect(getSchedule).toHaveBeenCalledTimes(1);
  });
});

describe('Assign board route: taking a person off a shift (#2065)', () => {
  it('names the person on the small window and in the question, and says when they are told', async () => {
    const board = publishableBoard({
      assignedVolunteerIds: ['ana'],
      state: 'published',
    });
    (board as { volunteers: object[] }).volunteers = [
      {
        volunteerId: 'ana',
        volunteerName: 'Ana Souza',
        ministryAccessLevel: 'volunteer',
      },
    ];
    getCycleBuilderData.mockResolvedValue(board);
    const user = userEvent.setup();
    renderRoute({
      initialPath: '/app/schedules/ministry-1/cycle-1/assign',
      churchTimezone: 'UTC',
    });
    await user.click(
      within(
        await screen.findByTestId('cycle-assignment-assignment-ana'),
      ).getByRole('button', { name: 'Ana Souza' }),
    );

    const picker = await screen.findByRole('dialog', { name: 'Ana Souza' });
    await user.click(
      within(picker).getByRole('button', { name: m.builder_ui_unassign() }),
    );

    const question = await screen.findByRole('alertdialog', {
      name: m.builder_ui_remove_title({ name: 'Ana Souza' }),
    });
    expect(question).toHaveTextContent(
      m.builder_ui_remove_told_on_send({ name: 'Ana Souza' }),
    );
    expect(
      within(question).getByRole('button', { name: m.builder_ui_cancel() }),
    ).toBeVisible();
  });
});

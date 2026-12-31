import { m } from '@church/i18n/messages';
import { parseInstant, setTestClock } from '@lunalabs/time';
import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { homeSectionQueryKey } from '@/shared/utils/home-query-keys';
import {
  HOME_USER_ID,
  renderHomePage,
} from '@/tests/features/core/home/components/render-home-page';
import {
  activeChurchApiMock,
  DEFAULT_CHURCH_ID,
} from '@/tests/setup/active-church';
import {
  callerCapabilitiesApiMock,
  callerCapabilitiesFixture,
} from '@/tests/setup/caller-capabilities';
import { notificationsApi } from '@/utils/api-instances';

const volunteerApi = vi.hoisted(() => ({
  listAvailabilityChecks: vi.fn(),
  getVolunteerDashboard: vi.fn(),
  getAvailabilityCheck: vi.fn(),
}));
// Home greets the signed-in person; the real session store's cleanup timer would outlive the test environment.
vi.mock('@/lib/auth-client', () => ({
  authClient: {
    useSession: () => ({ data: { user: { name: 'Any Caller' } } }),
  },
}));

vi.mock('@/utils/api-instances', async () => ({
  activeChurchApi: (await import('@/tests/setup/active-church'))
    .activeChurchApiMock,
  callerCapabilitiesApi: (await import('@/tests/setup/caller-capabilities'))
    .callerCapabilitiesApiMock,
  volunteerApi,
  notificationsApi: {
    getNotifications: vi.fn().mockResolvedValue({ items: [], unreadCount: 0 }),
    markNotificationRead: vi.fn().mockResolvedValue({ marked: true }),
  },
  setupApi: {
    getSetupProgress: vi.fn().mockResolvedValue({ hasEverOpenedCycle: true }),
  },
  adminApi: {
    getCycleAnchors: vi.fn().mockResolvedValue({ current: null, next: null }),
    listSchedules: vi.fn().mockResolvedValue({ schedules: [], counts: {} }),
    listMinistryDirectory: vi.fn().mockResolvedValue({ counts: {} }),
  },
  peopleApi: { listPeople: vi.fn().mockResolvedValue({ counts: {} }) },
  invitationsApi: {
    listInvitations: vi.fn().mockResolvedValue({ counts: {} }),
  },
}));
const mockNavigate = vi.hoisted(() => vi.fn());
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  useNavigate: () => mockNavigate,
  Link: ({
    to,
    params = {},
    children,
    className,
    'aria-label': label,
  }: {
    'aria-label'?: string;
    to: string;
    params?: Record<string, string>;
    children: React.ReactNode;
    className?: string;
  }) => (
    <a
      aria-label={label}
      className={className}
      href={to.replace(/\$(\w+)/g, (_, key: string) => params[key] ?? '')}
    >
      {children}
    </a>
  ),
}));

const check = (
  id: string,
  state: 'pending' | 'confirmed',
  answerBy?: string,
) => ({
  id,
  cycleId: `cycle-${id}`,
  cycleName: `Cycle ${id}`,
  ministryId: 'kids',
  ministryName: `Ministry ${id}`,
  state,
  answerBy,
  totalShiftCount: 4,
  unavailableShiftCount: 0,
});

const assignment = (id: string, day: number, swapRequested = false) => ({
  assignmentId: id,
  eventId: 'e',
  eventTitle: 'Sunday',
  shiftId: `s-${id}`,
  startTime: `2026-10-${day}T13:30:00.000Z`,
  endTime: `2026-10-${day}T15:00:00.000Z`,
  arrivalTime: null as string | null,
  ministryId: 'kids',
  ministryName: `Kids ${id}`,
  sectorName: 'Room',
  roleId: 'r',
  roleName: 'Teacher',
  status: 'pending' as const,
  timingState: 'upcoming' as const,
  swapRequested,
  replacing: false,
});

/** A whole dashboard response: nothing ahead or served unless a test says so. */
const dashboard = (
  overrides: Partial<
    Awaited<ReturnType<typeof volunteerApi.getVolunteerDashboard>>
  >,
) => ({
  nextAssignment: null,
  upcomingAssignments: [],
  unreadNotificationCount: 0,
  notificationPreview: [],
  ministryOptions: [],
  servingHistory: [],
  scheduledByMonth: [],
  ...overrides,
});

/** A shift as a month's detail lists it, on the given day. */
const monthShift = (id: string, day: string) => ({
  assignmentId: id,
  eventTitle: 'Sunday',
  startTime: `${day}T13:30:00.000Z`,
  endTime: `${day}T15:00:00.000Z`,
  roleName: 'Teacher',
  sectorName: 'Room',
});

const SERVING = { hasVolunteerMembership: true };

function givenServing(
  input: Parameters<typeof callerCapabilitiesFixture>[0] = SERVING,
) {
  callerCapabilitiesApiMock.getCallerCapabilities.mockResolvedValue(
    callerCapabilitiesFixture(input),
  );
}

describe('Home serving widgets', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Home keeps its dashboard on the device; each test starts without one.
    localStorage.clear();
    setTestClock({
      instant: parseInstant({ value: '2026-10-10T12:00:00.000Z' }),
    });
    activeChurchApiMock.listActiveChurchOptions.mockResolvedValue({
      churches: [{ churchId: DEFAULT_CHURCH_ID, name: 'St. Peter', areas: [] }],
    });
    volunteerApi.listAvailabilityChecks.mockResolvedValue({ checks: [] });
    volunteerApi.getVolunteerDashboard.mockResolvedValue(
      dashboard({
        upcomingAssignments: [],
        nextAssignment: null,
      }),
    );
  });

  it('splits next assignment, pending checks and upcoming into server-ordered widgets', async () => {
    givenServing();
    volunteerApi.listAvailabilityChecks.mockResolvedValue({
      checks: [
        check('open', 'pending', '2026-10-20'),
        check('soon', 'pending', '2026-10-13'),
        check('late', 'pending', '2026-10-01'),
      ],
    });
    const first = assignment('a-1', 11);
    volunteerApi.getVolunteerDashboard.mockResolvedValue(
      dashboard({
        nextAssignment: first,
        upcomingAssignments: [
          first,
          assignment('a-2', 12),
          assignment('a-3', 13),
        ],
      }),
    );
    renderHomePage();

    const widget = async (title: string) =>
      (await screen.findByRole('heading', { name: title })).closest(
        'section',
      ) as HTMLElement;
    const hrefs = (section: HTMLElement) =>
      within(section)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href'));

    const next = await widget(m.home_next_assignment());
    await within(next).findByRole('link', { name: 'Sunday' });
    // The title and "Ver escala"; asking for a swap lives on the shift page, not Home.
    expect(hrefs(next)).toEqual([
      '/app/my-schedule/a-1',
      '/app/my-schedule/a-1',
    ]);
    expect(within(next).queryByText(m.swap_ask())).not.toBeInTheDocument();
    // Live: the shift is tomorrow, so it says so with its start time.
    expect(within(next).getByText(m.home_live_tomorrow())).toBeVisible();
    expect(within(next).getByText(/^domingo, 11 de outubro · /)).toBeVisible();
    expect(within(next).getByText('Kids a-1 · Room · Teacher')).toBeVisible();

    const checks = await widget(m.home_pending_checks());
    await within(checks).findByText('Ministry open · Cycle open');
    // The server filters: Home asks for unconfirmed checks only.
    expect(volunteerApi.listAvailabilityChecks.mock.calls).toEqual([
      [{ state: 'pending' }],
    ]);
    // The overdue check leads Home in the Priority line, so the card does not ask for it again.
    expect(
      screen.getByText(
        m.home_priority_check_overdue({
          ministryName: 'Ministry late',
          cycleName: 'Cycle late',
        }),
      ),
    ).toBeVisible();
    expect(hrefs(checks)).toEqual([
      '/app/availability/open',
      '/app/availability/soon',
    ]);
    // Each check row is one link naming its Ministry, Cycle and the action.
    expect(
      within(checks)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(
      ['open', 'soon'].map((id) =>
        expect.stringMatching(
          new RegExp(
            `^Ministry ${id} · Cycle ${id}.*${m.home_answer_availability()}$`,
          ),
        ),
      ),
    );
    expect(within(checks).getByText('2')).toBeVisible();
    const deadline = (day: string) =>
      checks.querySelector(`time[datetime="${day}"]`)?.parentElement;
    // A deadline in the last days reads amber, with its countdown.
    expect(deadline('2026-10-13')).toHaveClass('text-amber-700');
    expect(
      within(checks).getByText(m.home_deadline_days_left({ count: 3 })),
    ).toBeVisible();
    expect(deadline('2026-10-20')).not.toHaveClass('text-destructive');
    expect(deadline('2026-10-20')).not.toHaveClass('text-amber-700');
    expect(
      within(checks).getByText(
        m.availability_list_answer_by({ date: 'terça-feira, 20 de outubro' }),
      ),
    ).toBeVisible();

    // The next assignment is not repeated in the upcoming list, which reads by week.
    const upcoming = await widget(m.home_upcoming_assignments());
    expect(
      within(upcoming).getByRole('heading', {
        name: m.home_agenda_next_week(),
      }),
    ).toBeVisible();
    expect(hrefs(upcoming)).toEqual([
      '/app/my-schedule',
      '/app/my-schedule/a-2',
      '/app/my-schedule/a-3',
    ]);
    expect(
      within(upcoming).getByRole('link', {
        name: m.home_see_all_my_schedules(),
      }),
    ).toHaveAttribute('href', '/app/my-schedule');
  });

  it('shows the next assignment as the hero and says what will arrive in the empty cards', async () => {
    givenServing();
    const first = assignment('a-1', 11);
    volunteerApi.getVolunteerDashboard.mockResolvedValue(
      dashboard({
        nextAssignment: first,
        upcomingAssignments: [first],
      }),
    );
    renderHomePage();

    expect(await screen.findByRole('link', { name: 'Sunday' })).toHaveAttribute(
      'href',
      '/app/my-schedule/a-1',
    );
    expect(screen.getByText(m.home_live_tomorrow())).toBeVisible();
    expect(screen.getByText(m.home_agenda_empty_title())).toBeVisible();
    expect(screen.getByText(m.home_checks_empty_title())).toBeVisible();
  });

  it('opens the next assignment, whatever its status, without asking for a response', async () => {
    givenServing();
    volunteerApi.getVolunteerDashboard.mockResolvedValue(
      dashboard({
        nextAssignment: { ...assignment('a-1', 11), status: 'pending' },
        upcomingAssignments: [],
      }),
    );
    renderHomePage();
    expect(
      await screen.findByRole('link', { name: m.home_open_assignment() }),
    ).toHaveAttribute('href', '/app/my-schedule/a-1');
  });

  it('leads with the open check when there is no next assignment', async () => {
    givenServing();
    volunteerApi.listAvailabilityChecks.mockResolvedValue({
      checks: [check('open', 'pending')],
    });
    renderHomePage();

    // One check is asked for once, by the Priority line; no card repeats it.
    expect(
      await screen.findByText(
        m.home_priority_check_pending({
          ministryName: 'Ministry open',
          cycleName: 'Cycle open',
        }),
      ),
    ).toBeVisible();
    expect(
      screen.queryByRole('heading', { name: m.home_pending_checks() }),
    ).not.toBeInTheDocument();
    // No next shift: the card stays and says how one will arrive.
    expect(screen.getByText(m.home_next_empty_title())).toBeVisible();
  });

  it('keeps every card when nothing waits, each saying what will arrive there', async () => {
    givenServing();
    renderHomePage();

    expect(await screen.findByText(m.home_next_empty_title())).toBeVisible();
    expect(screen.getByText(m.home_checks_empty_title())).toBeVisible();
    expect(screen.getByText(m.home_agenda_empty_title())).toBeVisible();
    // The empty months still show, with the note over them.
    expect(screen.getByText(m.home_serving_empty())).toBeVisible();
  });

  it('fails each read independently and retries it without masquerading as empty', async () => {
    givenServing();
    volunteerApi.getVolunteerDashboard.mockRejectedValueOnce(new Error('down'));
    volunteerApi.listAvailabilityChecks.mockResolvedValue({
      checks: [check('open', 'pending')],
    });
    renderHomePage();

    expect(await screen.findByText(m.my_schedule_load_error())).toBeVisible();
    expect(
      screen.getByText(
        m.home_priority_check_pending({
          ministryName: 'Ministry open',
          cycleName: 'Cycle open',
        }),
      ),
    ).toBeVisible();
    expect(
      screen.queryByText(m.home_next_empty_title()),
    ).not.toBeInTheDocument();

    volunteerApi.getVolunteerDashboard.mockResolvedValue(
      dashboard({
        nextAssignment: assignment('a-1', 11),
        upcomingAssignments: [],
      }),
    );
    // Nothing is known to be upcoming while the read has failed, so that widget is left out.
    expect(
      screen.queryByRole('heading', { name: m.home_upcoming_assignments() }),
    ).not.toBeInTheDocument();
    // Only the next-assignment widget owns the failed read and its retry.
    const retries = screen.getAllByRole('button', { name: m.home_retry() });
    expect(retries).toHaveLength(1);
    await userEvent.click(retries[0] as HTMLElement);
    expect(await screen.findByText(/Kids a-1/)).toBeVisible();
  });

  it('shows the checks error alone when only that read fails', async () => {
    givenServing();
    volunteerApi.listAvailabilityChecks.mockRejectedValueOnce(
      new Error('down'),
    );
    renderHomePage();

    expect(await screen.findByText(m.availability_list_error())).toBeVisible();
    // A failed read never reads as "nothing pending"; the next-shift read did succeed, with no shift.
    expect(
      screen.queryByText(m.home_checks_empty_title()),
    ).not.toBeInTheDocument();
    expect(await screen.findByText(m.home_next_empty_title())).toBeVisible();
  });

  it('shows loading states while the reads resolve', async () => {
    givenServing();
    volunteerApi.listAvailabilityChecks.mockReturnValue(new Promise(() => {}));
    volunteerApi.getVolunteerDashboard.mockReturnValue(new Promise(() => {}));
    renderHomePage();

    expect(
      await screen.findByRole('status', {
        name: m.availability_list_loading(),
      }),
    ).toBeVisible();
    expect(
      screen.getByRole('status', { name: m.my_schedule_loading() }),
    ).toBeVisible();
    // Unknown is not empty: no card says "nothing" while its read loads.
    expect(
      screen.queryByText(m.home_next_empty_title()),
    ).not.toBeInTheDocument();
  });

  it('fills the loading regions with skeletons after the delay and keeps data on refetch', async () => {
    givenServing();
    volunteerApi.listAvailabilityChecks.mockReturnValue(new Promise(() => {}));
    volunteerApi.getVolunteerDashboard.mockReturnValue(new Promise(() => {}));
    const loading = renderHomePage();
    const region = await screen.findByRole('status', {
      name: m.my_schedule_loading(),
    });
    expect(region).toHaveAttribute('aria-busy', 'true');
    await waitFor(() =>
      expect(region.querySelector('[data-slot="skeleton"]')).not.toBeNull(),
    );
    loading.unmount();

    const first = assignment('a-1', 11);
    volunteerApi.getVolunteerDashboard.mockResolvedValue(
      dashboard({
        upcomingAssignments: [],
        nextAssignment: first,
      }),
    );
    const { queryClient } = renderHomePage({
      queryClient: new QueryClient(),
    });
    expect(await screen.findByText(first.eventTitle)).toBeVisible();
    volunteerApi.getVolunteerDashboard.mockClear();
    volunteerApi.getVolunteerDashboard.mockReturnValue(new Promise(() => {}));
    void queryClient.invalidateQueries();
    await waitFor(() =>
      expect(volunteerApi.getVolunteerDashboard).toHaveBeenCalledTimes(1),
    );
    expect(screen.getByText(first.eventTitle)).toBeVisible();
    expect(
      screen.queryByRole('status', { name: m.my_schedule_loading() }),
    ).toBeNull();
  });

  it('gives the next shift a 44px link and names the see-all link', async () => {
    volunteerApi.getVolunteerDashboard.mockResolvedValue(
      dashboard({ nextAssignment: assignment('a', 11) }),
    );
    givenServing({ hasVolunteerMembership: true });
    renderHomePage();

    expect(await screen.findByRole('link', { name: 'Sunday' })).toHaveClass(
      'min-h-11',
    );
    expect(
      screen.getByRole('link', { name: m.home_see_all_my_schedules() }),
    ).toHaveTextContent(m.home_see_all());
  });

  it('serves a mixed persona and never reads for a non-serving caller', async () => {
    givenServing({ isChurchAdmin: true, hasVolunteerMembership: true });
    renderHomePage();
    await screen.findByText(m.home_next_empty_title());

    volunteerApi.listAvailabilityChecks.mockClear();
    volunteerApi.getVolunteerDashboard.mockClear();
    givenServing({ isChurchAdmin: true });
    renderHomePage({ queryClient: new QueryClient() });
    await screen.findByRole('heading', { name: m.home_people_group() });
    expect(volunteerApi.listAvailabilityChecks).not.toHaveBeenCalled();
    expect(volunteerApi.getVolunteerDashboard).not.toHaveBeenCalled();
  });

  it('scopes reads to Church and user under the Home serving key', async () => {
    givenServing();
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    renderHomePage({ queryClient });
    await screen.findByText(m.home_next_empty_title());

    await waitFor(() =>
      expect(
        queryClient.getQueryData(
          homeSectionQueryKey({
            section: 'serving',
            churchId: DEFAULT_CHURCH_ID,
            userId: HOME_USER_ID,
            parts: ['dashboard'],
          }),
        ),
      ).toBeDefined(),
    );
  });

  it('lists a pending upcoming assignment without a response label', async () => {
    givenServing();
    const next = assignment('a-1', 11);
    volunteerApi.getVolunteerDashboard.mockResolvedValue(
      dashboard({
        nextAssignment: next,
        upcomingAssignments: [
          next,
          { ...assignment('a-2', 12), status: 'pending' as const },
          assignment('a-3', 13),
        ],
      }),
    );
    renderHomePage();

    const upcoming = (
      await screen.findByRole('heading', {
        name: m.home_upcoming_assignments(),
      })
    ).closest('section') as HTMLElement;
    // Assignments are informational: a pending one is listed like any other, with no response label.
    await waitFor(() =>
      expect(
        within(upcoming)
          .getAllByRole('link')
          .map((link) => link.getAttribute('href')),
      ).toEqual([
        '/app/my-schedule',
        '/app/my-schedule/a-2',
        '/app/my-schedule/a-3',
      ]),
    );
    expect(within(upcoming).queryByText(/recusad/i)).not.toBeInTheDocument();
  });

  it("names the other shifts of the next shift's day there, not in the agenda", async () => {
    givenServing();
    const first = assignment('a-1', 11);
    const evening = {
      ...assignment('a-4', 11),
      startTime: '2026-10-11T21:30:00.000Z',
      endTime: '2026-10-11T23:00:00.000Z',
      roleName: 'Leader',
    };
    volunteerApi.getVolunteerDashboard.mockResolvedValue(
      dashboard({
        nextAssignment: first,
        upcomingAssignments: [first, evening, assignment('a-2', 20)],
      }),
    );
    renderHomePage();

    const next = (
      await screen.findByRole('heading', { name: m.home_next_assignment() })
    ).closest('section') as HTMLElement;
    expect(await within(next).findByText(m.home_same_day())).toBeVisible();
    expect(
      within(next).getByRole('link', { name: /^18:30–20:00\s*Leader$/ }),
    ).toHaveAttribute('href', '/app/my-schedule/a-4');
    const agenda = (
      await screen.findByRole('heading', {
        name: m.home_upcoming_assignments(),
      })
    ).closest('section') as HTMLElement;
    expect(
      within(agenda)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/app/my-schedule', '/app/my-schedule/a-2']);
    expect(
      within(agenda).getByRole('heading', {
        name: m.home_agenda_week_of({ date: '18 out' }),
      }),
    ).toBeVisible();
  });

  it('marks a shift whose swap is already asked for', async () => {
    givenServing();
    const first = assignment('a-1', 11, true);
    volunteerApi.getVolunteerDashboard.mockResolvedValue(
      dashboard({
        nextAssignment: first,
        upcomingAssignments: [],
      }),
    );
    renderHomePage();

    const next = (
      await screen.findByRole('heading', { name: m.home_next_assignment() })
    ).closest('section') as HTMLElement;
    expect(
      await within(next).findByText(m.my_schedule_swap_requested()),
    ).toBeVisible();
  });

  it('shows the arrival beside the time of the next assignment only when it has one', async () => {
    givenServing();
    const first = {
      ...assignment('a-1', 11),
      // 13:00Z is 10:00 in São Paulo.
      arrivalTime: '2026-10-11T13:00:00.000Z',
    };
    volunteerApi.getVolunteerDashboard.mockResolvedValue(
      dashboard({ nextAssignment: first, upcomingAssignments: [first] }),
    );
    renderHomePage();

    const next = (
      await screen.findByRole('heading', { name: m.home_next_assignment() })
    ).closest('section') as HTMLElement;
    const when = await within(next).findByText(/^domingo, 11 de outubro · /);
    expect(when).toHaveTextContent(
      /^domingo, 11 de outubro · 10:30–12:00 · Chegada 10:00$/,
    );
  });

  it('shows no arrival on a next assignment without one', async () => {
    givenServing();
    const first = assignment('a-1', 11);
    volunteerApi.getVolunteerDashboard.mockResolvedValue(
      dashboard({ nextAssignment: first, upcomingAssignments: [first] }),
    );
    renderHomePage();

    const next = (
      await screen.findByRole('heading', { name: m.home_next_assignment() })
    ).closest('section') as HTMLElement;
    const when = await within(next).findByText(/^domingo, 11 de outubro · /);
    expect(when).toHaveTextContent(/^domingo, 11 de outubro · 10:30–12:00$/);
    expect(within(next).queryByText(/Chegada/)).not.toBeInTheDocument();
  });

  it('marks a shift a cover put them in as the Replacement (#1521)', async () => {
    givenServing();
    const first = { ...assignment('a-1', 11), replacing: true };
    volunteerApi.getVolunteerDashboard.mockResolvedValue(
      dashboard({
        nextAssignment: first,
        upcomingAssignments: [],
      }),
    );
    renderHomePage();

    const next = (
      await screen.findByRole('heading', { name: m.home_next_assignment() })
    ).closest('section') as HTMLElement;
    expect(
      await within(next).findByText(m.my_schedule_replacing()),
    ).toBeVisible();
  });

  it('shows serving facts: six-month total, monthly average and what is scheduled', async () => {
    givenServing();
    const first = assignment('a-1', 20);
    volunteerApi.getVolunteerDashboard.mockResolvedValue(
      dashboard({
        nextAssignment: first,
        upcomingAssignments: [first, assignment('a-2', 27)],
        ministryOptions: [{ id: 'kids', name: 'Kids' }],
        servingHistory: (
          [
            ['2026-05-01', []],
            ['2026-06-01', ['2026-06-07']],
            ['2026-07-01', ['2026-07-05', '2026-07-12']],
            ['2026-08-01', []],
            ['2026-09-01', ['2026-09-06', '2026-09-13', '2026-09-20']],
            ['2026-10-01', ['2026-10-04', '2026-10-05', '2026-10-06']],
          ] as const
        ).map(([month, days]) => ({
          month,
          served: days.length,
          shifts: days.map((day) => monthShift(`served-${day}`, day)),
        })),
        // Uncapped: November's shift is beyond the upcoming list.
        scheduledByMonth: [
          {
            month: '2026-10-01',
            shifts: [
              monthShift('a-1', '2026-10-20'),
              monthShift('a-2', '2026-10-27'),
            ],
          },
          { month: '2026-11-01', shifts: [monthShift('a-9', '2026-11-08')] },
        ],
      }),
    );
    renderHomePage();

    const stats = (
      await screen.findByRole('heading', { name: m.home_serving_title() })
    ).closest('section') as HTMLElement;
    const fact = (label: string) =>
      within(stats).getByText(label).nextElementSibling?.textContent;
    expect(fact(m.home_stats_total())).toBe('9');
    expect(fact(m.home_stats_average())).toBe('1,5');
    expect(fact(m.home_stats_scheduled())).toBe('3');
    // October: three served, two still ahead; a month opens its detail.
    expect(
      within(stats).getByRole('button', {
        name: m.home_serving_month_label({
          month: 'Outubro 2026',
          served: m.home_serving_detail_served_other({ count: 3 }),
          upcoming: m.home_serving_detail_scheduled_other({ count: 2 }),
        }),
      }),
    ).toBeVisible();
    // A single shift reads singular.
    expect(
      within(stats).getByRole('button', {
        name: m.home_serving_month_label({
          month: 'Novembro 2026',
          served: m.home_serving_detail_served_other({ count: 0 }),
          upcoming: m.home_serving_detail_scheduled_one(),
        }),
      }),
    ).toBeVisible();
    expect(within(stats).getByText('Kids')).toBeVisible();

    // October's detail: its five days, three at first, the rest on request.
    await userEvent.click(
      within(stats).getByRole('button', { name: /^Outubro 2026/ }),
    );
    const detail = await screen.findByRole('dialog');
    const days = () => within(detail).getAllByRole('heading', { level: 4 });
    expect(days()).toHaveLength(3);
    await userEvent.click(
      within(detail).getByRole('button', {
        name: m.home_serving_detail_more(),
      }),
    );
    expect(days()).toHaveLength(5);
    expect(
      within(detail).queryByRole('button', {
        name: m.home_serving_detail_more(),
      }),
    ).not.toBeInTheDocument();
  });

  it('shows what changed, newest first, each opening where it points', async () => {
    givenServing();
    vi.mocked(notificationsApi.getNotifications).mockResolvedValue({
      items: [
        {
          id: 'n-1',
          kind: 'swap_request_answered',
          createdAt: '2026-10-09T12:00:00.000Z',
          data: {
            assignmentId: 'a-9',
            ministryId: 'kids',
            ministryName: 'Kids',
            leaderName: 'Ana',
            churchTimezone: 'America/Sao_Paulo',
            outcome: 'kept',
            shift: {
              eventTitle: 'Sunday',
              roleName: 'Teacher',
              sectorName: 'Room',
              startsAt: '2026-10-11T13:30:00.000Z',
              endsAt: '2026-10-11T15:00:00.000Z',
            },
          },
        },
      ],
      unreadCount: 1,
    } as unknown as Awaited<
      ReturnType<typeof notificationsApi.getNotifications>
    >);
    renderHomePage();

    const updates = (
      await screen.findByRole('heading', { name: m.home_updates_title() })
    ).closest('section') as HTMLElement;
    await within(updates).findByText(
      m.notification_swap_request_answered_title(),
    );
    expect(
      within(updates)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/app/notifications']);
    expect(within(updates).getByText('1')).toBeVisible();
    // The row opens its target through the shared open action.
    await userEvent.click(
      within(updates).getByRole('button', {
        name: new RegExp(m.notification_swap_request_answered_title()),
      }),
    );
    expect(mockNavigate).toHaveBeenCalledWith({
      to: '/app/my-schedule/$assignmentId',
      params: { assignmentId: 'a-9' },
    });
  });
  it('shows the availability request in Priority: what is asked and the days left', async () => {
    givenServing();
    volunteerApi.listAvailabilityChecks.mockResolvedValue({
      checks: [check('open', 'pending', '2026-10-13')],
    });
    volunteerApi.getAvailabilityCheck.mockResolvedValue({
      id: 'open',
      answerBy: '2026-10-13',
      counts: { openDays: 2, pastDays: 0, publishedDays: 0, openShifts: 3 },
      days: [
        { date: '2026-11-01', state: 'open', shifts: [] },
        { date: '2026-11-04', state: 'open', shifts: [] },
        { date: '2026-10-01', state: 'past', shifts: [] },
      ],
    });
    renderHomePage();

    const priority = (
      await screen.findByRole('heading', { name: m.home_priority() })
    ).closest('section') as HTMLElement;
    expect(
      await within(priority).findByText(
        `${m.home_priority_shifts_other({ count: 3 })} ${m.home_priority_days_other({ count: 2 })}`,
      ),
    ).toBeVisible();
    // Three days left to answer, by the deadline.
    expect(within(priority).getByText('3')).toBeVisible();
    expect(
      within(priority).getByText(m.home_priority_left_unit_other()),
    ).toBeVisible();
    // Only the days still open are shown.
    expect(within(priority).getAllByText('nov')).toHaveLength(2);
    expect(
      within(priority).getByRole('link', { name: m.home_priority_answer() }),
    ).toHaveAttribute('href', '/app/availability/open');
  });
});

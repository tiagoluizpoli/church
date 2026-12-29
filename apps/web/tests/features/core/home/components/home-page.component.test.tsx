import { m } from '@church/i18n/messages';
import { formatLongCalendarDay, parseCalendarDay } from '@lunalabs/time';
import { QueryClient } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { PriorityLine } from '@/features/core/home/components/priority-line';
import { useChurchPriority } from '@/features/core/home/hooks/use-church-priority';
import type { PrioritySource } from '@/shared/components/home-priority.types';
import type { WidgetDefinition } from '@/shared/components/home-widget-registry.types';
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
  CALLER_MEMBER_ID,
  callerCapabilitiesApiMock,
  callerCapabilitiesFixture,
} from '@/tests/setup/caller-capabilities';
import {
  adminApi,
  invitationsApi,
  notificationsApi,
  peopleApi,
  volunteerApi,
} from '@/utils/api-instances';

// Home greets the signed-in person; the real session store's cleanup timer would outlive the test environment.
vi.mock('@/lib/auth-client', () => ({
  authClient: {
    useSession: () => ({ data: { user: { name: 'Any Caller' } } }),
  },
}));

vi.mock('@/utils/api-instances', async () => ({
  adminApi: {
    listSchedules: vi.fn().mockResolvedValue({
      schedules: [],
      counts: { ['to_prepare']: 2, asking: 3, assigning: 4, published: 5 },
    }),
    getCycleAnchors: vi.fn().mockResolvedValue({ current: null, next: null }),
    getScheduleInsights: vi.fn().mockResolvedValue({ cycles: [], focus: null }),
    listMinistryDirectory: vi
      .fn()
      .mockResolvedValue({ counts: { review: 3, noSectors: 1 } }),
  },
  setupApi: {
    getSetupProgress: vi.fn().mockResolvedValue({ hasEverOpenedCycle: true }),
  },
  peopleApi: {
    getOwnOwnershipTransfer: vi.fn().mockResolvedValue({ pending: null }),
    listPeople: vi.fn().mockResolvedValue({
      counts: {
        total: 12,
        admins: 1,
        finance: 0,
        leaders: 2,
        volunteers: 7,
        withoutMinistry: 3,
      },
    }),
  },
  invitationsApi: {
    listInvitations: vi
      .fn()
      .mockResolvedValue({ counts: { pending: 4, expired: 2 } }),
  },
  notificationsApi: {
    getNotifications: vi.fn().mockResolvedValue({ items: [], unreadCount: 0 }),
    markNotificationRead: vi.fn().mockResolvedValue({ marked: true }),
  },
  activeChurchApi: (await import('@/tests/setup/active-church'))
    .activeChurchApiMock,
  callerCapabilitiesApi: (await import('@/tests/setup/caller-capabilities'))
    .callerCapabilitiesApiMock,
  volunteerApi: {
    listAvailabilityChecks: vi.fn().mockResolvedValue({ checks: [] }),
    getVolunteerDashboard: vi.fn().mockResolvedValue({
      nextAssignment: null,
      upcomingAssignments: [],
      unreadNotificationCount: 0,
      notificationPreview: [],
      ministryOptions: [],
      servingHistory: [],
      scheduledByMonth: [],
    }),
  },
}));

const mockNavigate = vi.hoisted(() => vi.fn());
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  useNavigate: () => mockNavigate,
  Link: ({
    children,
    to,
    params = {},
    search,
    'aria-label': label,
  }: {
    'aria-label'?: string;
    children: React.ReactNode;
    to: string;
    params?: Record<string, string>;
    search?: Record<string, unknown>;
  }) => {
    const path = to.replace(/\$(\w+)/g, (_, key: string) => params[key] ?? '');
    return (
      <a
        aria-label={label}
        href={
          search
            ? `${path}?${new URLSearchParams(Object.entries(search).map(([key, value]) => [key, String(value)]))}`
            : path
        }
      >
        {children}
      </a>
    );
  },
}));

const toastSuccess = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({
  toast: { success: toastSuccess, info: vi.fn(), warning: vi.fn() },
}));

const churchSection = () =>
  screen.queryByRole('heading', { name: m.home_people_group() });
const leadershipSection = () =>
  screen.queryByRole('heading', { name: m.home_attention_schedules() });
// Every serving caller gets "O que mudou"; Próxima escala only appears when one exists.
// "O que mudou" is the serving section's mark: one line while nothing is unread.
const servingSection = () =>
  screen.queryByRole('heading', { name: m.home_updates_title() }) ??
  screen.queryByRole('link', { name: m.home_updates_see_notifications() });

function givenCapabilities(
  input: Parameters<typeof callerCapabilitiesFixture>[0],
) {
  callerCapabilitiesApiMock.getCallerCapabilities.mockResolvedValue(
    callerCapabilitiesFixture(input),
  );
}

/** Nothing unread: the bell says so, Home adds no line. */
async function expectNoNotificationLine() {
  await waitFor(() =>
    expect(notificationsApi.getNotifications).toHaveBeenCalled(),
  );
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  expect(
    screen.queryByRole('link', { name: /Notificações ·/ }),
  ).not.toBeInTheDocument();
}

/** Makes a read fail, keeping its usual answer to put back afterwards. */
function rejecting(read: Mock) {
  const answer = read.getMockImplementation();
  read.mockRejectedValue(new Error('down'));
  return { read, answer };
}

describe('HomePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    activeChurchApiMock.listActiveChurchOptions.mockResolvedValue({
      churches: [{ churchId: DEFAULT_CHURCH_ID, name: 'St. Peter', areas: [] }],
    });
  });

  it('shows loading, never the welcome, while capabilities resolve', () => {
    callerCapabilitiesApiMock.getCallerCapabilities.mockReturnValue(
      new Promise(() => {}),
    );
    renderHomePage();

    expect(
      screen.getByRole('status', { name: m.home_loading() }),
    ).toBeVisible();
    expect(
      screen.queryByText(m.home_welcome({ churchName: 'St. Peter' })),
    ).not.toBeInTheDocument();
  });

  it('shows a retryable error, not the welcome or any section, when the read fails', async () => {
    callerCapabilitiesApiMock.getCallerCapabilities.mockRejectedValueOnce(
      new Error('down'),
    );
    renderHomePage();

    expect(await screen.findByText(m.home_load_error())).toBeVisible();
    expect(screen.queryByText(/Nothing needs you/)).not.toBeInTheDocument();
    expect(churchSection()).not.toBeInTheDocument();
    expect(leadershipSection()).not.toBeInTheDocument();
    expect(servingSection()).not.toBeInTheDocument();

    givenCapabilities({ isChurchAdmin: true });
    await userEvent.click(screen.getByRole('button', { name: m.home_retry() }));

    expect(
      await screen.findByRole('heading', { name: m.home_people_group() }),
    ).toBeVisible();
  });

  it('welcomes a plain member by Church name with no section or Ministry prompt', async () => {
    givenCapabilities({});
    renderHomePage();

    expect(
      await screen.findByText(m.home_welcome({ churchName: 'St. Peter' })),
    ).toBeVisible();
    expect(churchSection()).not.toBeInTheDocument();
    expect(leadershipSection()).not.toBeInTheDocument();
    expect(servingSection()).not.toBeInTheDocument();
    await expectNoNotificationLine();
  });

  it.each([
    {
      part: 'the Notificações line',
      input: {},
      fail: () => rejecting(vi.mocked(notificationsApi.getNotifications)),
      message: () => m.home_notifications_load_error(),
    },
    {
      part: '"O que mudou"',
      input: { hasVolunteerMembership: true },
      fail: () => rejecting(vi.mocked(notificationsApi.getNotifications)),
      message: () => m.home_notifications_load_error(),
    },
    {
      part: 'the member welcome',
      input: {},
      fail: () => rejecting(activeChurchApiMock.listActiveChurchOptions),
      message: () => m.home_welcome_load_error(),
    },
    {
      part: 'the people counts',
      input: { isChurchAdmin: true },
      fail: () => rejecting(vi.mocked(peopleApi.listPeople)),
      message: () => m.home_people_load_error(),
    },
  ])('names $part when only it fails, not the whole Home', async ({
    input,
    fail,
    message,
  }) => {
    givenCapabilities(input);
    const { read, answer } = fail();
    try {
      renderHomePage();

      expect((await screen.findAllByText(message()))[0]).toBeVisible();
      expect(screen.queryByText(m.home_load_error())).not.toBeInTheDocument();
    } finally {
      // The module mock's default answer serves the other tests.
      read.mockImplementation(answer ?? (() => Promise.resolve()));
    }
  });

  it.each([
    [
      'admin without a Volunteer profile',
      { isChurchAdmin: true },
      [true, true, false],
    ],
    ['leader', { ledMinistries: 1 }, [false, true, false]],
    ['Volunteer', { hasVolunteerMembership: true }, [false, false, true]],
    [
      'leader and Volunteer',
      { ledMinistries: 2, hasVolunteerMembership: true },
      [false, true, true],
    ],
    [
      'admin and Volunteer',
      { isChurchAdmin: true, hasVolunteerMembership: true },
      [true, true, true],
    ],
  ])('mounts additive sections for %s', async (_name, input, [
    church,
    leadership,
    serving,
  ]) => {
    givenCapabilities(input);
    renderHomePage();

    // A serving caller's notifications live in "O que mudou" (one line when
    // nothing is unread); everyone else keeps the link.
    if (serving)
      await screen.findByRole('link', {
        name: m.home_updates_see_notifications(),
      });
    else await expectNoNotificationLine();
    expect(Boolean(churchSection())).toBe(church);
    expect(Boolean(leadershipSection())).toBe(leadership);
    expect(Boolean(servingSection())).toBe(serving);
    expect(screen.queryByText(/Nothing needs you/)).not.toBeInTheDocument();
  });

  it.each([
    ['plain member', {}],
    ['leader', { ledMinistries: 1 }],
    ['Volunteer', { hasVolunteerMembership: true }],
    [
      'leader and Volunteer',
      { ledMinistries: 1, hasVolunteerMembership: true },
    ],
  ])('welcomes a %s with the Notificações line while Scheduling is off', async (_name, input) => {
    givenCapabilities({ ...input, schedulingOff: true });
    renderHomePage();

    expect(
      await screen.findByText(m.home_welcome({ churchName: 'St. Peter' })),
    ).toBeVisible();
    await expectNoNotificationLine();
    expect(churchSection()).not.toBeInTheDocument();
    expect(leadershipSection()).not.toBeInTheDocument();
    expect(servingSection()).not.toBeInTheDocument();
    expect(volunteerApi.listAvailabilityChecks).not.toHaveBeenCalled();
    expect(volunteerApi.getVolunteerDashboard).not.toHaveBeenCalled();
    expect(adminApi.getScheduleInsights).not.toHaveBeenCalled();
  });

  it('keeps the Igreja section alone for an Owner or Admin who serves while Scheduling is off', async () => {
    givenCapabilities({
      isChurchAdmin: true,
      hasVolunteerMembership: true,
      schedulingOff: true,
    });
    renderHomePage();

    expect(
      await screen.findByRole('heading', { name: m.home_people_group() }),
    ).toBeVisible();
    await expectNoNotificationLine();
    expect(leadershipSection()).not.toBeInTheDocument();
    expect(servingSection()).not.toBeInTheDocument();
    expect(volunteerApi.listAvailabilityChecks).not.toHaveBeenCalled();
  });

  it.each([
    ['waiting', 3],
    ['up to date', 0],
  ])('leaves "ministérios para revisar" out of Precisa de atenção while Scheduling is off (%s)', async (_, review) => {
    vi.mocked(adminApi.listMinistryDirectory).mockResolvedValueOnce({
      counts: { review, noSectors: 1 },
    } as never);
    givenCapabilities({ isChurchAdmin: true, schedulingOff: true });
    renderHomePage();

    expect(
      await screen.findByText(m.home_ministries_no_sectors()),
    ).toBeVisible();
    expect(
      screen.queryByText(new RegExp(m.home_ministries_review(), 'i')),
    ).toBeNull();
  });

  it('groups Home by role, in its own order, each Priority in its own section', async () => {
    givenCapabilities({ isChurchAdmin: true, hasVolunteerMembership: true });
    renderHomePage();
    await screen.findByRole('heading', { name: m.home_priority() });
    await screen.findByRole('heading', { name: m.home_attention_schedules() });

    expect(
      screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent),
    ).toEqual([
      m.home_role_scheduling_title(),
      m.home_role_church_title(),
      m.home_role_serving_title(),
    ]);
    expect(
      screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent),
    ).toEqual([
      m.home_attention_schedules(),
      m.home_cycle_band(),
      m.home_trend_coverage(),
      m.home_trend_title(),
      // People without a Ministry is the Church's work, so its Priority opens the church section.
      m.home_priority(),
      m.home_people_group(),
      m.home_attention_group(),
      // Serving, with nothing waiting: the wide column, then the narrow one.
      m.home_next_assignment(),
      m.home_upcoming_assignments(),
      m.home_serving_title(),
      m.home_pending_checks(),
      // Nothing unread: "O que mudou" is one line, with no heading.
    ]);
    expect(
      screen.getByText(m.home_role_scheduling_hint_admin()),
    ).toBeInTheDocument();
  });

  it('keeps Servindo first for a leader who has something unread', async () => {
    givenCapabilities({ ledMinistries: 1, hasVolunteerMembership: true });
    vi.mocked(notificationsApi.getNotifications).mockResolvedValue({
      items: [],
      unreadCount: 1,
    });
    renderHomePage();
    await screen.findByRole('heading', { name: m.home_attention_schedules() });

    await waitFor(() =>
      expect(screen.getAllByRole('heading', { level: 2 })[0]).toHaveTextContent(
        m.home_role_serving_title(),
      ),
    );
    vi.mocked(notificationsApi.getNotifications).mockResolvedValue({
      items: [],
      unreadCount: 0,
    });
  });

  it("keeps today's order for someone who only serves", async () => {
    givenCapabilities({ hasVolunteerMembership: true });
    renderHomePage();

    expect(
      await screen.findByRole('heading', { name: m.home_next_assignment() }),
    ).toBeVisible();
  });

  it('says in "Agora" the Swap requests that wait and the date of the first', async () => {
    givenCapabilities({ ledMinistries: 1 });
    const usual = vi.mocked(adminApi.listSchedules).getMockImplementation();
    vi.mocked(adminApi.listSchedules).mockResolvedValue({
      schedules: [],
      counts: {},
      firstSwapRequest: {
        ministryId: 'm-kids',
        ministryName: 'Kids',
        cycleId: 'c-jan',
        count: 3,
        shiftStart: '2099-01-03T13:00:00.000Z',
      },
    } as never);
    renderHomePage();

    expect(
      await screen.findByText(
        m.home_priority_swaps_other({
          ministryName: 'Kids',
          count: 3,
          when: formatLongCalendarDay({
            day: parseCalendarDay({ value: '2099-01-03' }),
            locale: 'pt-BR',
          }),
        }),
      ),
    ).toBeVisible();
    expect(
      screen.getByRole('link', { name: m.home_priority_open_schedule() }),
    ).toHaveAttribute('href', '/app/schedules/m-kids/c-jan');
    vi.mocked(adminApi.listSchedules).mockImplementation(usual as never);
  });

  it('does not say in "Precisa de atenção" what "Agora" already says', async () => {
    givenCapabilities({ isChurchAdmin: true });
    renderHomePage();
    await screen.findByText(m.home_priority_people_other({ count: 3 }));
    const attention = (
      await screen.findByRole('heading', { name: m.home_attention_group() })
    ).closest('section') as HTMLElement;

    await within(attention).findByRole('link', { name: /Convites pendentes/ });
    expect(
      within(attention).queryByRole('link', { name: /Pessoas sem ministério/ }),
    ).not.toBeInTheDocument();
    expect(within(attention).queryByText(/todos têm ministério/i)).toBeNull();
    expect(
      screen.getByRole('link', { name: m.home_see_all_people() }),
    ).toHaveTextContent(m.home_see_all());
  });

  it('tells a leader the Liderança section holds only the Ministries they lead', async () => {
    givenCapabilities({ ledMinistries: 1, hasVolunteerMembership: true });
    renderHomePage();

    expect(
      await screen.findByText(m.home_role_scheduling_hint_leader()),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(m.home_role_scheduling_hint_admin()),
    ).not.toBeInTheDocument();
  });

  it('names the section only for screen readers when the caller holds one role', async () => {
    givenCapabilities({ hasVolunteerMembership: true });
    renderHomePage();

    const title = await screen.findByRole('heading', {
      level: 2,
      name: m.home_role_serving_title(),
    });
    expect(title.closest('header')).toHaveClass('sr-only');
  });

  it('leads with one sentence and one action for what needs the caller first', async () => {
    givenCapabilities({ isChurchAdmin: true });
    renderHomePage();

    expect(
      await screen.findByText(m.home_priority_people_other({ count: 3 })),
    ).toBeVisible();
    expect(
      screen.getByRole('link', { name: m.home_priority_see_people() }),
    ).toHaveAttribute('href', '/app/people?ministryId=none');
  });

  it("shows a leader's biggest gap in Priority with its share filled, and each Cycle's facts in the chart", async () => {
    givenCapabilities({ ledMinistries: 1 });
    vi.mocked(adminApi.getScheduleInsights).mockResolvedValueOnce({
      cycles: [
        {
          cycleId: 'c-dec',
          name: 'Dezembro',
          needed: 164,
          filled: 14,
          asked: 150,
          answered: 1,
        },
      ],
      focus: {
        cycleId: 'c-dec',
        name: 'Dezembro',
        ministries: [
          { ministryId: 'm-kids', name: 'Kids', needed: 164, filled: 14 },
        ],
      },
    } as Awaited<ReturnType<typeof adminApi.getScheduleInsights>>);
    renderHomePage();

    const priority = (
      await screen.findByRole('heading', { name: m.home_priority() })
    ).closest('section') as HTMLElement;
    // 14 of 164 is 8.5%: floored, as Cobertura reads it.
    expect(await within(priority).findByText('8%')).toBeVisible();
    expect(
      within(priority).getByText(
        m.home_priority_filled_of({ filled: 14, needed: 164 }),
      ),
    ).toBeVisible();
    expect(
      within(priority).getByRole('link', {
        name: m.home_priority_open_schedule(),
      }),
    ).toHaveAttribute('href', '/app/schedules/m-kids/c-dec');
    // The chart is drawn for the eye; its numbers are listed for a screen reader.
    const trend = (
      screen
        .getByRole('heading', { name: m.home_trend_title() })
        .closest('section') as HTMLElement
    ).querySelector('dl') as HTMLElement;
    expect(within(trend).getByText('Dezembro')).toBeInTheDocument();
    expect(trend).toHaveTextContent(`${m.home_trend_coverage()}: 8% (14/164)`);
    expect(trend).toHaveTextContent(`${m.home_trend_answered()}: 0% (1/150)`);
  });

  it('links whole-scope counts to the matching list filters', async () => {
    givenCapabilities({ isChurchAdmin: true });
    // "Agora" is about a gap, so people without a Ministry stay in the list.
    vi.mocked(adminApi.getScheduleInsights).mockResolvedValueOnce({
      cycles: [],
      focus: {
        cycleId: 'c-dec',
        name: 'Dezembro',
        ministries: [
          { ministryId: 'm-kids', name: 'Kids', needed: 2, filled: 1 },
        ],
      },
    } as Awaited<ReturnType<typeof adminApi.getScheduleInsights>>);
    renderHomePage();
    expect(
      await screen.findByRole('link', { name: /A preparar 2/ }),
    ).toHaveAttribute('href', '/app/schedules?stage=to_prepare');
    expect(screen.getByRole('link', { name: /Consultando 3/ })).toHaveAttribute(
      'href',
      '/app/schedules?stage=asking',
    );
    expect(
      screen.getByRole('link', { name: /Pessoas sem ministério 3/ }),
    ).toHaveAttribute('href', '/app/people?ministryId=none');
    expect(
      screen.getByRole('link', { name: /Convites pendentes 4/ }),
    ).toHaveAttribute('href', '/app/people/invitations?status=pending');
    expect(
      screen.getByRole('link', { name: /Convites expirados 2/ }),
    ).toHaveAttribute('href', '/app/people/invitations?status=expired');
    expect(
      screen.getByRole('link', { name: /Ministérios para revisar 3/ }),
    ).toHaveAttribute('href', '/app/ministries?status=review');
    expect(
      screen.getByRole('link', { name: /Ministérios sem setores 1/ }),
    ).toHaveAttribute('href', '/app/ministries?status=no-sectors');
  });

  it('lists only what waits, folds the rest into one line, and never rounds someone to 0% or 100%', async () => {
    givenCapabilities({ isChurchAdmin: true });
    vi.mocked(peopleApi.listPeople).mockResolvedValueOnce({
      items: [],
      options: { ministries: [] },
      counts: {
        total: 250,
        admins: 1,
        finance: 0,
        leaders: 0,
        volunteers: 249,
        withoutMinistry: 2,
      },
    });
    vi.mocked(invitationsApi.listInvitations).mockResolvedValueOnce({
      items: [],
      options: { ministries: [], invitedAs: [] },
      counts: { pending: 4, expired: 0, closed: 0 },
    });
    vi.mocked(adminApi.listMinistryDirectory).mockResolvedValueOnce({
      ministries: [],
      counts: { total: 1, review: 0, noSectors: 0 },
    });
    renderHomePage();

    const attention = (
      await screen.findByRole('heading', { name: m.home_attention_group() })
    ).closest('section') as HTMLElement;
    expect(
      await within(attention).findByRole('link', {
        name: /Convites pendentes 4/,
      }),
    ).toBeVisible();
    // "Agora" says the two without a Ministry, so the list does not.
    expect(
      within(attention).queryByRole('link', { name: /Pessoas sem ministério/ }),
    ).not.toBeInTheDocument();
    expect(
      within(attention).queryByRole('link', { name: /Convites expirados/ }),
    ).not.toBeInTheDocument();
    expect(
      within(attention).getByText(
        m.home_attention_clear_list({
          items:
            'nenhum convite expirado, nenhum ministério para revisar e nenhum ministério sem setores',
        }),
      ),
    ).toBeVisible();
    // 1 of 250 is 0.4% and 249 of 250 is 99.6%: neither reads as none or everyone.
    expect(
      screen.getByRole('link', { name: /Administradores <1% 1/ }),
    ).toBeVisible();
    expect(
      screen.getByRole('link', { name: /Voluntários >99% 249/ }),
    ).toBeVisible();
  });

  it('collapses zero attention counts while retaining the People group', async () => {
    givenCapabilities({ isChurchAdmin: true });
    vi.mocked(peopleApi.listPeople).mockResolvedValueOnce({
      items: [],
      options: { ministries: [] },
      counts: {
        total: 12,
        admins: 1,
        finance: 0,
        leaders: 2,
        volunteers: 7,
        withoutMinistry: 0,
      },
    });
    vi.mocked(invitationsApi.listInvitations).mockResolvedValueOnce({
      items: [],
      options: { ministries: [], invitedAs: [] },
      counts: { pending: 0, expired: 0, closed: 0 },
    });
    vi.mocked(adminApi.listMinistryDirectory).mockResolvedValueOnce({
      ministries: [],
      counts: { total: 1, review: 0, noSectors: 0 },
    });
    renderHomePage();
    expect(
      await screen.findByText(m.home_attention_clear_title()),
    ).toBeVisible();
    expect(
      screen.getByRole('heading', { name: m.home_people_group() }),
    ).toBeVisible();
    expect(
      screen.queryByRole('link', { name: /Pessoas sem ministério/ }),
    ).not.toBeInTheDocument();
  });

  it('opens an "O que mudou" row straight at its target and marks it read', async () => {
    givenCapabilities({ hasVolunteerMembership: true });
    const notificationId = '11111111-1111-4111-8111-111111111111';
    vi.mocked(notificationsApi.getNotifications).mockResolvedValue({
      items: [
        {
          id: notificationId,
          kind: 'event_cancelled',
          category: 'events',
          needsAction: false,
          data: {
            cycleId: notificationId,
            eventId: notificationId,
            eventTitle: 'Culto',
            start: '2026-12-06T12:00:00.000Z',
            churchTimezone: 'America/Sao_Paulo',
            shifts: [],
          },
          createdAt: '2026-12-01T12:00:00.000Z',
        },
      ],
      unreadCount: 1,
    } as Awaited<ReturnType<typeof notificationsApi.getNotifications>>);
    const user = userEvent.setup();
    renderHomePage();

    const updates = (
      await screen.findByRole('heading', { name: m.home_updates_title() })
    ).closest('section');
    if (!updates) throw new Error('Expected the "O que mudou" widget');
    const row = await within(updates).findByRole('button', {
      name: /^Não lida:\s*Cancelado: Culto/,
    });
    vi.mocked(notificationsApi.getNotifications).mockResolvedValue({
      items: [],
      unreadCount: 0,
    });
    await user.click(row);

    expect(notificationsApi.markNotificationRead).toHaveBeenCalledWith(
      notificationId,
    );
    expect(mockNavigate).toHaveBeenCalledWith({ to: '/app/my-schedule' });
    // Read while on Home: it stays, dimmed, until Home is left or reloaded.
    const kept = await within(updates).findByRole('button', {
      name: /^Cancelado: Culto/,
    });
    expect(kept).toHaveClass('opacity-60');
    expect(
      screen.queryByText(m.home_updates_nothing_new(), { exact: false }),
    ).not.toBeInTheDocument();
  });

  it('lists the newest four unread in "O que mudou" and counts the rest', async () => {
    givenCapabilities({ hasVolunteerMembership: true });
    const items = [1, 2, 3, 4, 5, 6].map((n) => ({
      id: `11111111-1111-4111-8111-11111111111${n}`,
      kind: 'schedule_published' as const,
      category: 'schedules' as const,
      data: {
        cycleId: DEFAULT_CHURCH_ID,
        cycleName: 'Dezembro',
        ministryId: DEFAULT_CHURCH_ID,
        ministryName: `Ministério ${n}`,
        churchTimezone: 'America/Sao_Paulo',
        shifts: [],
      },
      needsAction: false,
      createdAt: `2026-12-0${7 - n}T12:00:00.000Z`,
    }));
    vi.mocked(notificationsApi.getNotifications).mockResolvedValue({
      items,
      unreadCount: 6,
    });
    renderHomePage();

    const updates = (
      await screen.findByRole('heading', { name: m.home_updates_title() })
    ).closest('section');
    if (!updates) throw new Error('Expected the "O que mudou" widget');
    expect(notificationsApi.getNotifications).toHaveBeenCalledWith(
      expect.objectContaining({ unread: 'true' }),
    );
    const rows = await within(updates).findAllByRole('button');
    expect(
      rows.map((row) => row.textContent?.match(/Ministério \d/)?.[0]),
    ).toEqual(['Ministério 1', 'Ministério 2', 'Ministério 3', 'Ministério 4']);
    expect(within(updates).getByText('e mais 2 não lidas')).toBeVisible();
    expect(within(updates).getByText('6')).toBeVisible();
    expect(
      within(updates).getByRole('link', { name: m.home_updates_see_all() }),
    ).toHaveAttribute('href', '/app/notifications');
  });

  it('collapses "O que mudou" to one line when nothing is unread', async () => {
    givenCapabilities({ hasVolunteerMembership: true });
    vi.mocked(notificationsApi.getNotifications).mockResolvedValue({
      items: [],
      unreadCount: 0,
    });
    renderHomePage();

    const line = await screen.findByText('Nada novo', { exact: false });
    expect(
      within(line).getByRole('link', { name: 'Ver notificações' }),
    ).toHaveAttribute('href', '/app/notifications');
    expect(
      screen.queryByRole('heading', { name: m.home_updates_title() }),
    ).not.toBeInTheDocument();
  });

  it('uses singular unread wording in the compact notification link', async () => {
    givenCapabilities({});
    vi.mocked(notificationsApi.getNotifications).mockResolvedValueOnce({
      items: [],
      unreadCount: 1,
    });
    renderHomePage();
    expect(
      await screen.findByRole('link', { name: 'Notificações · 1 não lida' }),
    ).toBeVisible();
  });

  it('drops a section’s cached reads when its capacity is lost, keeping held ones', async () => {
    givenCapabilities({ isChurchAdmin: true, hasVolunteerMembership: true });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const keyFor = (section: 'church' | 'serving') =>
      homeSectionQueryKey({
        section,
        churchId: DEFAULT_CHURCH_ID,
        userId: HOME_USER_ID,
      });
    queryClient.setQueryData(keyFor('church'), { secret: true });
    queryClient.setQueryData(keyFor('serving'), { mine: true });
    renderHomePage({ queryClient });
    await screen.findByRole('heading', { name: m.home_people_group() });
    expect(queryClient.getQueryData(keyFor('church'))).toBeDefined();

    givenCapabilities({ hasVolunteerMembership: true });
    await queryClient.invalidateQueries({ queryKey: ['caller-capabilities'] });

    await waitFor(() =>
      expect(queryClient.getQueryData(keyFor('church'))).toBeUndefined(),
    );
    expect(queryClient.getQueryData(keyFor('serving'))).toBeDefined();
  });

  it('reads the leadership again, and drops the old answer, when a leadership is added', async () => {
    givenCapabilities({ ledMinistries: 1 });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const insights = vi.mocked(adminApi.getScheduleInsights);
    renderHomePage({ queryClient });
    await waitFor(() => expect(insights).toHaveBeenCalledTimes(1));
    const leadership = () =>
      queryClient.getQueriesData({
        queryKey: homeSectionQueryKey({
          section: 'leadership',
          churchId: DEFAULT_CHURCH_ID,
          userId: HOME_USER_ID,
          parts: ['insights'],
        }),
      });
    const [[before]] = leadership();

    givenCapabilities({ ledMinistries: 2 });
    await queryClient.invalidateQueries({ queryKey: ['caller-capabilities'] });

    await waitFor(() => expect(insights).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(leadership()).toHaveLength(1));
    const [[after]] = leadership();
    expect(after).not.toEqual(before);
  });

  it("never shows another Church's leadership after the Active Church switches", async () => {
    const otherChurchId = 'church-2';
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const insightsOf = (name: string) =>
      ({
        cycles: [
          { cycleId: 'c', name, needed: 10, filled: 5, asked: 4, answered: 2 },
        ],
        focus: null,
      }) as Awaited<ReturnType<typeof adminApi.getScheduleInsights>>;
    // The same User leads a Ministry with the same id in both Churches.
    givenCapabilities({ ledMinistries: 1 });
    vi.mocked(adminApi.getScheduleInsights).mockResolvedValueOnce(
      insightsOf('Ciclo da primeira'),
    );
    const first = renderHomePage({ queryClient });
    expect(await screen.findAllByText('Ciclo da primeira')).not.toHaveLength(0);
    first.unmount();

    callerCapabilitiesApiMock.getCallerCapabilities.mockResolvedValue(
      callerCapabilitiesFixture({ churchId: otherChurchId, ledMinistries: 1 }),
    );
    // The second Church's read never answers: whatever shows came from the cache.
    vi.mocked(adminApi.getScheduleInsights).mockReturnValueOnce(
      new Promise(() => {}),
    );
    renderHomePage({ queryClient, churchId: otherChurchId });

    await waitFor(() =>
      expect(vi.mocked(adminApi.getScheduleInsights)).toHaveBeenCalledTimes(2),
    );
    expect(await screen.findByText(m.home_trend_title())).toBeInTheDocument();
    expect(screen.queryAllByText('Ciclo da primeira')).toHaveLength(0);
  });

  it('shows access-denied, membership-removed and Church-only banners at the top', async () => {
    givenCapabilities({});
    renderHomePage({
      notice: {
        accessDenied: true,
        removedFrom: 'Old Church',
        joinedChurch: 'St. Peter',
        invitedMinistry: 'Youth',
      },
    });

    const alerts = await screen.findAllByRole('alert');
    expect(alerts.map((a) => a.textContent)).toEqual([
      m.switch_church_access_denied(),
      m.no_access_removed_from({ churchName: 'Old Church' }),
      m.home_church_only_warning({
        churchName: 'St. Peter',
        ministryName: 'Youth',
      }),
    ]);
  });

  it('announces joined and declined Ministry Invitations once', async () => {
    givenCapabilities({});
    renderHomePage({
      notice: { joinedMinistry: 'Care', invitationDeclined: true },
    });

    await waitFor(() => expect(toastSuccess).toHaveBeenCalledTimes(2));
    expect(toastSuccess).toHaveBeenCalledWith(
      m.ministry_invitation_joined_toast({ ministryName: 'Care' }),
    );
    expect(toastSuccess).toHaveBeenCalledWith(
      m.ministry_invitation_declined_toast(),
    );
  });
});

describe('HomePage assembled from a Module’s parts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    activeChurchApiMock.listActiveChurchOptions.mockResolvedValue({
      churches: [{ churchId: DEFAULT_CHURCH_ID, name: 'St. Peter', areas: [] }],
    });
  });

  it('shows the Module’s widgets in order and the lowest-ranked priority candidate', async () => {
    givenCapabilities({ isChurchAdmin: true });
    // Core's own source answers too: three people without a Ministry.
    const prioritySources: PrioritySource[] = [
      () => ({
        pending: false,
        candidates: [
          { id: 'later', rank: 99, role: 'church', display: <p>Later</p> },
          { id: 'first', rank: 1, role: 'church', display: <p>First</p> },
        ],
      }),
      useChurchPriority,
    ];
    const moduleWidget = (id: string): WidgetDefinition => ({
      id,
      capacity: (caps) => caps.leadership,
      span: 6,
      role: 'scheduling',
      Component: () => <p>Module widget {id}</p>,
      cacheSection: 'leadership',
    });
    renderHomePage({
      prioritySources,
      widgets: [
        moduleWidget('one'),
        moduleWidget('two'),
        {
          id: 'church-priority',
          capacity: (caps) => caps.church,
          span: 12,
          role: 'church',
          Component: (props) => (
            <PriorityLine
              {...props}
              sources={prioritySources}
              section="church"
            />
          ),
          cacheSection: 'church',
        },
      ],
    });

    expect(await screen.findByText('First')).toBeVisible();
    expect(screen.queryByText('Later')).not.toBeInTheDocument();
    expect(
      screen.queryByText(m.home_priority_people_other({ count: 3 })),
    ).not.toBeInTheDocument();
    expect(
      screen.getAllByText(/Module widget/).map((cell) => cell.textContent),
    ).toEqual(['Module widget one', 'Module widget two']);
  });
});

describe('the waiting Ownership Transfer', () => {
  const getOwnOwnershipTransfer = peopleApi.getOwnOwnershipTransfer as Mock;
  const pending = (canCancel: boolean) => ({
    pending: {
      id: 'transfer-1',
      receiver: { memberId: 'mem-nina', name: 'Nina Novaes' },
      effectiveAt: '2026-12-21T12:00:00.000Z',
      canCancel,
    },
  });
  const line = (says: string) =>
    screen.findByText(
      (_, element) => element?.tagName === 'P' && element.textContent === says,
    );
  const link = () => screen.queryByRole('link', { name: 'Ver a passagem' });

  beforeEach(() => {
    getOwnOwnershipTransfer.mockResolvedValue({ pending: null });
  });

  it('tells the Owner who becomes Responsável and when, with the way to it', async () => {
    getOwnOwnershipTransfer.mockResolvedValue(pending(true));
    givenCapabilities({ isChurchAdmin: true });
    renderHomePage();

    expect(
      await line(
        'Nina Novaes passa a ser Responsável em 21/12/2026 09:00. Até lá, nada muda.',
      ),
    ).toBeVisible();
    expect(link()).toHaveAttribute(
      'href',
      `/app/people/${CALLER_MEMBER_ID}/access`,
    );
  });

  it.each([
    ['who has no page of their own in Pessoas', {}, false],
    ['who is an Admin', { isChurchAdmin: true }, true],
  ])('speaks to the receiver %s', async (_name, capabilities, hasLink) => {
    getOwnOwnershipTransfer.mockResolvedValue(pending(false));
    givenCapabilities(capabilities);
    renderHomePage();

    expect(
      await line(
        'Você passa a ser Responsável em 21/12/2026 09:00. Até lá, nada muda.',
      ),
    ).toBeVisible();
    expect(Boolean(link())).toBe(hasLink);
  });

  it('says nothing to anybody else, nor when it can’t be read', async () => {
    givenCapabilities({ isChurchAdmin: true });
    const { unmount } = renderHomePage();
    await screen.findByRole('heading', { name: m.home_people_group() });
    expect(screen.queryByText(/Até lá, nada muda/)).toBeNull();
    unmount();

    getOwnOwnershipTransfer.mockRejectedValue(new Error('down'));
    renderHomePage();
    await screen.findByRole('heading', { name: m.home_people_group() });
    expect(screen.queryByText(/Até lá, nada muda/)).toBeNull();
  });
});

import { m } from '@church/i18n/messages';
import { overwriteGetLocale } from '@church/i18n/runtime';
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AssignmentDetailPage } from '@/features/scheduling/volunteers/components/assignment-detail-page';
import type { GetAssignmentDetail200 } from '@/infrastructure/api/churchAPI.schemas';
import { CallerCapabilitiesScopeProvider } from '@/shared/components/caller-capabilities-scope';
import { CALLER_CAPABILITIES_QUERY_KEY } from '@/shared/hooks/use-caller-capabilities';
import { callerCapabilitiesFixture } from '@/tests/setup/caller-capabilities';
import { renderWithProviders } from '@/tests/setup/render';

const api = vi.hoisted(() => ({
  getAssignmentDetail: vi.fn(),
  raiseSwapRequest: vi.fn(),
  withdrawSwapRequest: vi.fn(),
  getCallerCapabilities: vi.fn(),
}));
vi.mock('@/utils/api-instances', () => ({
  volunteerApi: api,
  callerCapabilitiesApi: api,
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    params = {},
    children,
  }: {
    to: string;
    params?: Record<string, string>;
    children: React.ReactNode;
  }) => (
    <a href={to.replace(/\$(\w+)/g, (_, key: string) => params[key] ?? '')}>
      {children}
    </a>
  ),
}));

const DETAIL: GetAssignmentDetail200 = {
  assignmentId: 'a-1',
  eventId: 'e-1',
  eventTitle: 'Sunday Service',
  // 13:00Z is 10:00 in São Paulo, 12 Oct 2026 (a Monday).
  startTime: '2026-10-12T13:00:00.000Z',
  endTime: '2026-10-12T15:00:00.000Z',
  arrivalTime: null,
  cycleId: 'cycle-1',
  ministryId: 'kids',
  ministryName: 'Kids',
  sectorName: 'Babies Room',
  roleName: 'Teacher',
  leaderName: 'Ana Leader',
  roster: [
    {
      sectorName: 'Babies Room',
      roleName: 'Teacher',
      people: [
        { name: 'Maria L.', isYou: true, photoUrl: null },
        { name: 'Joao P.', isYou: false, photoUrl: null },
      ],
      openCount: 1,
    },
  ],
  leftSchedule: false,
  swapRequest: null,
  replacing: null,
};

beforeEach(() => {
  overwriteGetLocale(() => 'en');
  // Only Date is faked, so async queries and user events keep running.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-01T10:00:00Z') });
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  overwriteGetLocale(() => 'en');
  vi.resetAllMocks();
});

function renderPage() {
  return renderWithProviders(<AssignmentDetailPage assignmentId="a-1" />, {
    churchTimezone: 'America/Sao_Paulo',
  });
}

describe('AssignmentDetailPage', () => {
  it('renders the facts in the Church Timezone, the roster, the highlight and the open spots', async () => {
    api.getAssignmentDetail.mockResolvedValue(DETAIL);
    renderPage();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Sunday Service' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('You serve as Teacher in Babies Room, Kids ministry.'),
    ).toBeInTheDocument();
    // The same day and time format as the My schedule list, then how soon.
    expect(screen.getByText('Mon 12 Oct · 10:00–12:00')).toBeInTheDocument();
    expect(screen.getByText('in 11 days')).toBeInTheDocument();
    expect(screen.getByText('Ministry leader')).toBeInTheDocument();
    expect(screen.getByText('Ana Leader')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Who is serving' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 3, name: 'Babies Room · Teacher' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Joao P.')).toBeInTheDocument();
    // Open spots are one count, never one line each.
    expect(screen.getByText('1 open spot')).toBeInTheDocument();
    expect(screen.getByText('Maria L.')).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(screen.getByText('Joao P.')).not.toHaveAttribute('aria-current');
  });

  it('seats a teammate who deleted their account as Conta excluída, muted, not open', async () => {
    overwriteGetLocale(() => 'pt-BR');
    const [group] = DETAIL.roster;
    api.getAssignmentDetail.mockResolvedValue({
      ...DETAIL,
      roster: [
        {
          ...group,
          people: [
            { name: 'Maria L.', isYou: true, photoUrl: null },
            { name: null, isYou: false, photoUrl: null },
          ],
        },
      ],
    });
    renderPage();

    const name = await screen.findByText('Conta excluída');
    expect(name).toHaveClass('text-muted-foreground');
    expect(name.closest('a')).toBeNull();
    expect(screen.queryByText('Joao P.')).toBeNull();
    // The same one open spot: the deleted account's place stays filled.
    expect(screen.getByText('1 vaga em aberto')).toBeInTheDocument();
    expect(screen.queryByText('2 vagas em aberto')).toBeNull();
  });

  it('counts several open spots once and lists a group with nobody yet', async () => {
    api.getAssignmentDetail.mockResolvedValue({
      ...DETAIL,
      roster: [
        ...DETAIL.roster,
        {
          sectorName: 'Toddlers',
          roleName: 'Helper',
          people: [],
          openCount: 3,
        },
      ],
    });
    renderPage();
    expect(await screen.findByText('3 open spots')).toBeInTheDocument();
    expect(screen.getAllByText(/open spot/)).toHaveLength(2);
  });

  it('marks a past shift as over: no swap, past-tense copy, same full-schedule link', async () => {
    api.getAssignmentDetail.mockResolvedValue(DETAIL);
    vi.setSystemTime(new Date('2026-10-12T16:00:00Z'));
    renderPage();
    expect(
      await screen.findByText(
        'You served as Teacher in Babies Room, Kids ministry.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('already happened')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Who served' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Ask to swap' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'See full schedule' }),
    ).toHaveAttribute('href', '/app/my-schedule/kids/cycle-1');
  });

  it('says the shift is happening now once it has started', async () => {
    api.getAssignmentDetail.mockResolvedValue(DETAIL);
    vi.setSystemTime(new Date('2026-10-12T14:00:00Z'));
    renderPage();
    expect(await screen.findByText('happening now')).toBeInTheDocument();
    expect(
      screen.getByText('You serve as Teacher in Babies Room, Kids ministry.'),
    ).toBeInTheDocument();
  });

  it('shows the arrival beside the time only when the Shift has one', async () => {
    api.getAssignmentDetail.mockResolvedValue({
      ...DETAIL,
      // 12:30Z is 09:30 in São Paulo.
      arrivalTime: '2026-10-12T12:30:00.000Z',
    });
    renderPage();
    expect(await screen.findByTestId('assignment-when-chip')).toHaveTextContent(
      'Mon 12 Oct · 10:00–12:00 · Arrive 09:30 · in 11 days',
    );
  });

  it('shows no arrival when the Shift has none', async () => {
    api.getAssignmentDetail.mockResolvedValue(DETAIL);
    renderPage();
    const when = await screen.findByTestId('assignment-when-chip');
    expect(when).toHaveTextContent('Mon 12 Oct · 10:00–12:00 · in 11 days');
    expect(when).not.toHaveTextContent('Arrive');
  });

  it('adds the year to a shift outside the current year', async () => {
    api.getAssignmentDetail.mockResolvedValue({
      ...DETAIL,
      // 13:00Z is 10:00 in São Paulo, Sunday 7 Feb 2027.
      startTime: '2027-02-07T13:00:00.000Z',
      endTime: '2027-02-07T15:00:00.000Z',
    });
    renderPage();
    expect(
      await screen.findByText('Sun 7 Feb 2027 · 10:00–12:00'),
    ).toBeInTheDocument();
  });

  it('keeps the last copy offline and holds the swap request until online', async () => {
    api.getAssignmentDetail.mockResolvedValue(DETAIL);
    const online = vi.spyOn(window.navigator, 'onLine', 'get');
    online.mockReturnValue(false);
    renderPage();
    expect(await screen.findByText('Offline mode')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ask to swap' })).toBeDisabled();
    online.mockRestore();
  });

  it('names the Ministry only when it differs from the Sector, and links back on mobile', async () => {
    api.getAssignmentDetail.mockResolvedValue({
      ...DETAIL,
      ministryName: 'Babies Room',
    });
    renderPage();
    expect(
      await screen.findByText('You serve as Teacher in Babies Room.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/ministry\./)).toBeNull();
    expect(screen.getByRole('link', { name: 'My schedule' })).toHaveAttribute(
      'href',
      '/app/my-schedule',
    );
  });

  it('links to the full Schedule', async () => {
    api.getAssignmentDetail.mockResolvedValue(DETAIL);
    renderPage();
    const link = await screen.findByRole('link', { name: 'See full schedule' });
    expect(link).toHaveAttribute('href', '/app/my-schedule/kids/cycle-1');
  });

  const REASON = 'Family trip that weekend';

  /** Opens the sheet and types a reason; resolves on the reason step. */
  async function typeReason(
    user: ReturnType<typeof userEvent.setup>,
    reason = REASON,
  ) {
    await user.click(
      await screen.findByRole('button', { name: 'Ask to swap' }),
    );
    await user.type(screen.getByLabelText("Why can't you serve?"), reason);
  }

  async function sendWithReason(
    user: ReturnType<typeof userEvent.setup>,
    reason = REASON,
  ) {
    await typeReason(user, reason);
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await user.click(screen.getByRole('button', { name: 'Send request' }));
  }

  it('asks only why, with the event and date, a live minimum hint and who sees it', async () => {
    api.getAssignmentDetail.mockResolvedValue(DETAIL);
    const user = userEvent.setup();
    renderPage();
    await user.click(
      await screen.findByRole('button', { name: 'Ask to swap' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Ask to swap' });
    expect(
      within(dialog).getByText('Sunday Service · Mon 12 Oct · 10:00–12:00'),
    ).toBeVisible();
    const reason = screen.getByLabelText("Why can't you serve?");
    expect(reason).toHaveAccessibleDescription(
      "Write at least 10 characters · 10 to go Only the ministry's leaders see this.",
    );
    expect(screen.queryByText(/take your place/)).toBeNull();
    const next = screen.getByRole('button', { name: 'Continue' });
    expect(next).toBeDisabled();
    // Trimmed: spaces never count towards the minimum.
    await user.type(reason, '  Trip   ');
    expect(
      screen.getByText('Write at least 10 characters · 6 to go'),
    ).toBeVisible();
    expect(next).toBeDisabled();
    await user.type(reason, 'abroad');
    expect(screen.getByText('13 / 500 characters')).toBeVisible();
    expect(next).toBeEnabled();
    expect(api.raiseSwapRequest).not.toHaveBeenCalled();
  });

  it('confirms calmly, naming the leader, quoting the reason, then sends the trimmed reason', async () => {
    api.getAssignmentDetail.mockResolvedValue(DETAIL);
    api.raiseSwapRequest.mockResolvedValue({});
    const user = userEvent.setup();
    renderPage();
    await typeReason(user, `  ${REASON}  `);
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    const dialog = screen.getByRole('dialog', { name: 'Send the request?' });
    expect(
      within(dialog).getByText('Sunday Service · Mon 12 Oct · 10:00–12:00'),
    ).toBeVisible();
    expect(
      within(dialog).getByText(
        'This lets Ana Leader know. You stay on the schedule until Ana Leader changes it.',
      ),
    ).toBeVisible();
    expect(within(dialog).getByText('Your reason')).toBeVisible();
    expect(within(dialog).getByText(REASON)).toBeVisible();
    expect(screen.queryByLabelText("Why can't you serve?")).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Send request' }));
    await waitFor(() =>
      expect(api.raiseSwapRequest).toHaveBeenCalledWith('a-1', {
        note: REASON,
      }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
  });

  it('says "your leader" on the confirmation when the Assignment has no leader', async () => {
    api.getAssignmentDetail.mockResolvedValue({ ...DETAIL, leaderName: null });
    const user = userEvent.setup();
    renderPage();
    await typeReason(user);
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(
      screen.getByText(
        'This lets your leader know. You stay on the schedule until they change it.',
      ),
    ).toBeVisible();
  });

  it('goes Back to the reason with the text kept', async () => {
    api.getAssignmentDetail.mockResolvedValue(DETAIL);
    const user = userEvent.setup();
    renderPage();
    await typeReason(user);
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('dialog', { name: 'Ask to swap' })).toBeVisible();
    expect(screen.getByLabelText("Why can't you serve?")).toHaveValue(REASON);
    expect(api.raiseSwapRequest).not.toHaveBeenCalled();
  });

  it('busies only the send button while the swap request is in flight', async () => {
    api.getAssignmentDetail.mockResolvedValue(DETAIL);
    api.raiseSwapRequest.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    renderPage();
    await sendWithReason(user);
    const sending = await screen.findByRole('button', { name: /Sending/ });
    expect(sending).toBeDisabled();
    expect(sending.querySelector('svg.animate-spin')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Back' })).toBeEnabled();
    expect(screen.getByText(REASON)).toBeVisible();
  });

  it('hides the entry once the Shift has started', async () => {
    api.getAssignmentDetail.mockResolvedValue(DETAIL);
    vi.setSystemTime(new Date('2026-10-12T13:00:00Z'));
    renderPage();
    await screen.findByRole('link', { name: 'See full schedule' });
    expect(
      screen.queryByRole('button', { name: 'Ask to swap' }),
    ).not.toBeInTheDocument();
  });

  const OPEN = {
    id: 's-1',
    status: 'open',
    note: REASON,
    reply: null,
    raisedAt: '2026-10-01T10:00:00.000Z',
    keptAt: null,
    lookingLeaderName: null,
  } as const;

  /** The banner's progress steps, in order, with the one still to come marked. */
  const progress = () =>
    within(screen.getByRole('list', { name: 'Request progress' }))
      .getAllByRole('listitem')
      .map(
        (step) =>
          `${step.textContent}${step.getAttribute('aria-current') === 'step' ? ' (next)' : ''}`,
      );

  it('shows the sent banner: the reason, still scheduled until the leader acts, sent → decision, withdraw', async () => {
    api.getAssignmentDetail.mockResolvedValue({ ...DETAIL, swapRequest: OPEN });
    renderPage();
    const banner = await screen.findByRole('region', {
      name: 'Swap request sent',
    });
    expect(progress()).toEqual(['Sent', "Leader's decision (next)"]);
    expect(
      within(banner).getByText(
        'You stay on the schedule until Ana Leader changes it.',
      ),
    ).toBeVisible();
    expect(within(banner).getByText(REASON)).toBeVisible();
    expect(
      within(banner).getByRole('button', { name: 'Withdraw request' }),
    ).toBeVisible();
    expect(within(banner).queryByText(/earlier request/)).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Ask to swap' }),
    ).not.toBeInTheDocument();
  });

  it('adds the step naming the leader who shares that they are looking, between sent and decision', async () => {
    api.getAssignmentDetail.mockResolvedValue({
      ...DETAIL,
      swapRequest: { ...OPEN, lookingLeaderName: 'Bia Costa' },
    });
    renderPage();
    const banner = await screen.findByRole('region', {
      name: 'Swap request sent',
    });
    expect(progress()).toEqual([
      'Sent',
      'Bia Costa is looking into it',
      "Leader's decision (next)",
    ]);
    expect(
      within(banner).getByText(
        'You stay on the schedule until Bia Costa changes it.',
      ),
    ).toBeVisible();
  });

  it('names the person looking, not the leader, even when the Assignment has no leader', async () => {
    api.getAssignmentDetail.mockResolvedValue({
      ...DETAIL,
      leaderName: null,
      swapRequest: { ...OPEN, lookingLeaderName: 'Bia Costa' },
    });
    renderPage();
    expect(
      await screen.findByText(
        'You stay on the schedule until Bia Costa changes it.',
      ),
    ).toBeVisible();
  });

  it.each([
    { status: 'kept', settled: 'Ana Leader kept you on the schedule' },
    {
      status: 'covered',
      settled:
        'Swap request covered · your leader moved you to Teacher in Babies Room',
    },
    {
      status: 'expired',
      settled: 'Swap request expired · the shift has started',
    },
    { status: 'withdrawn', settled: 'Ask to swap' },
  ] as const)('never says a leader is looking once the request is $status', async ({
    status,
    settled,
  }) => {
    api.getAssignmentDetail.mockResolvedValue({
      ...DETAIL,
      swapRequest: { ...OPEN, status, lookingLeaderName: 'Bia Costa' },
    });
    renderPage();
    expect(await screen.findByText(settled)).toBeInTheDocument();
    expect(screen.queryByText(/is looking into it/)).toBeNull();
  });

  it('says "your leader" in the sent banner when the Assignment has no leader', async () => {
    api.getAssignmentDetail.mockResolvedValue({
      ...DETAIL,
      leaderName: null,
      swapRequest: OPEN,
    });
    renderPage();
    expect(
      await screen.findByText(
        'You stay on the schedule until your leader changes it.',
      ),
    ).toBeVisible();
  });

  it('shows the kept banner with the leader’s message and the ask again', async () => {
    api.getAssignmentDetail.mockResolvedValue({
      ...DETAIL,
      swapRequest: {
        ...OPEN,
        status: 'kept',
        reply: 'Please stay',
        keptAt: '2026-10-03T12:00:00.000Z',
      },
    });
    renderPage();
    const banner = await screen.findByRole('region', {
      name: 'Ana Leader kept you on the schedule',
    });
    expect(progress()).toEqual(['Sent', 'Kept']);
    expect(
      within(banner).getByText('Message from your leader: Please stay'),
    ).toBeVisible();
    expect(within(banner).queryByText(REASON)).toBeNull();
    expect(
      within(banner).queryByRole('button', { name: 'Withdraw request' }),
    ).toBeNull();
    expect(
      screen.getByText("Still can't make it? You can ask again."),
    ).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Ask to swap' }),
    ).toBeInTheDocument();
  });

  it('shows the kept banner without a message line when the leader left none', async () => {
    api.getAssignmentDetail.mockResolvedValue({
      ...DETAIL,
      leaderName: null,
      swapRequest: {
        ...OPEN,
        status: 'kept',
        keptAt: '2026-10-03T12:00:00.000Z',
      },
    });
    renderPage();
    expect(
      await screen.findByRole('region', {
        name: 'Your leader kept you on the schedule',
      }),
    ).toBeVisible();
    expect(screen.queryByText(/Message from your leader/)).toBeNull();
  });

  it('shows the sent banner with a line that the earlier one was kept after asking again', async () => {
    api.getAssignmentDetail.mockResolvedValue({
      ...DETAIL,
      swapRequest: { ...OPEN, keptAt: '2026-10-03T12:00:00.000Z' },
    });
    renderPage();
    const banner = await screen.findByRole('region', {
      name: 'Swap request sent',
    });
    expect(progress()).toEqual(['Sent', "Leader's decision (next)"]);
    // 12:00Z is 09:00 in São Paulo, Saturday 3 Oct.
    expect(
      within(banner).getByText('Your earlier request was kept on Sat 3 Oct.'),
    ).toBeVisible();
    expect(within(banner).getByText(REASON)).toBeVisible();
    expect(
      within(banner).getByRole('button', { name: 'Withdraw request' }),
    ).toBeVisible();
    expect(screen.queryByText(/You can ask again/)).toBeNull();
  });

  /** The page under the caller's rules, as the shell reads them. */
  function renderWithRules(queryClient = new QueryClient()) {
    renderWithProviders(
      <CallerCapabilitiesScopeProvider churchId="church" userId="person">
        <AssignmentDetailPage assignmentId="a-1" />
      </CallerCapabilitiesScopeProvider>,
      { churchTimezone: 'America/Sao_Paulo', queryClient },
    );
    return queryClient;
  }
  const rules = (schedulingLocked: boolean) =>
    callerCapabilitiesFixture({
      churchId: 'church',
      hasVolunteerMembership: true,
      schedulingLocked,
    });

  it('under the Lock offers no swap and no withdraw; the Assignment and its banner stay (spec #1552)', async () => {
    api.getCallerCapabilities.mockResolvedValue(rules(true));
    api.getAssignmentDetail.mockResolvedValue({ ...DETAIL, swapRequest: OPEN });
    renderWithRules();
    const banner = await screen.findByRole('region', {
      name: 'Swap request sent',
    });
    expect(within(banner).getByText(REASON)).toBeVisible();
    await waitFor(() => expect(api.getCallerCapabilities).toHaveBeenCalled());
    await waitFor(() =>
      expect(
        within(banner).queryByRole('button', { name: 'Withdraw request' }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getByText('Maria L.')).toBeVisible();
    expect(
      screen.getByRole('link', { name: 'See full schedule' }),
    ).toBeVisible();
  });

  it('drops the ask to swap once the rules read again say locked, and offers it unlocked', async () => {
    api.getCallerCapabilities.mockResolvedValue(rules(false));
    api.getAssignmentDetail.mockResolvedValue(DETAIL);
    const queryClient = renderWithRules();
    expect(
      await screen.findByRole('button', { name: 'Ask to swap' }),
    ).toBeVisible();

    // What a refused save does: the caller's rules are read again (api-client).
    api.getCallerCapabilities.mockResolvedValue(rules(true));
    await act(() =>
      queryClient.invalidateQueries({
        queryKey: CALLER_CAPABILITIES_QUERY_KEY,
      }),
    );

    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Ask to swap' }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getByText('Sunday Service')).toBeVisible();
  });

  it('shows the expired banner as before, with no reason, progress or withdraw', async () => {
    api.getAssignmentDetail.mockResolvedValue({
      ...DETAIL,
      swapRequest: { ...OPEN, status: 'expired' },
    });
    renderPage();
    expect(
      await screen.findByText('Swap request expired · the shift has started'),
    ).toBeVisible();
    expect(screen.queryByText(REASON)).toBeNull();
    expect(screen.queryByRole('list', { name: 'Request progress' })).toBeNull();
    expect(screen.queryByText(/stay on the schedule/)).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Withdraw request' }),
    ).toBeNull();
  });

  /** What the requester reads after a cover took them off: the spot, without their seat. */
  const LEFT = {
    ...DETAIL,
    leftSchedule: true,
    roster: [
      {
        sectorName: 'Babies Room',
        roleName: 'Teacher',
        people: [{ name: 'Joao P.', isYou: false, photoUrl: null }],
        openCount: 2,
      },
    ],
    swapRequest: { ...OPEN, status: 'covered', reply: 'Boa viagem' },
  } satisfies GetAssignmentDetail200;

  it('says they left the schedule after a cover: the leader’s message, sent → covered, read-only', async () => {
    api.getAssignmentDetail.mockResolvedValue(LEFT);
    renderPage();
    const banner = await screen.findByRole('region', {
      name: 'You left this schedule',
    });
    expect(progress()).toEqual(['Sent', 'Covered']);
    expect(
      within(banner).getByText('Message from your leader: Boa viagem'),
    ).toBeVisible();
    expect(within(banner).queryByText(REASON)).toBeNull();
    expect(
      screen.getByText('Your place was Teacher in Babies Room, Kids ministry.'),
    ).toBeVisible();
    expect(screen.queryByText(/You serve as/)).toBeNull();
    expect(screen.queryByText('You')).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Ask to swap' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Withdraw request' }),
    ).toBeNull();
  });

  it('leaves out the message line when the leader left none', async () => {
    api.getAssignmentDetail.mockResolvedValue({
      ...LEFT,
      swapRequest: { ...LEFT.swapRequest, reply: null },
    });
    renderPage();
    expect(
      await screen.findByRole('region', { name: 'You left this schedule' }),
    ).toBeVisible();
    expect(screen.queryByText(/Message from your leader/)).toBeNull();
  });

  it('tells the Replacement they stepped into a swap: who arranged it and the leader’s message (#1521)', async () => {
    api.getAssignmentDetail.mockResolvedValue({
      ...DETAIL,
      replacing: {
        arrangedByName: 'Ana Leader',
        message: 'Obrigada por cobrir',
      },
    });
    renderPage();
    const banner = await screen.findByRole('region', {
      name: 'You stepped in for someone who asked to swap',
    });
    expect(within(banner).getByText('Arranged by Ana Leader.')).toBeVisible();
    expect(within(banner).getByText('Obrigada por cobrir')).toBeVisible();
    // Still their own shift: they may ask to swap it too.
    expect(screen.getByRole('button', { name: 'Ask to swap' })).toBeVisible();
  });

  it('leaves out the leader and message lines the cover did not record, in pt-BR (#1521)', async () => {
    overwriteGetLocale(() => 'pt-BR');
    api.getAssignmentDetail.mockResolvedValue({
      ...DETAIL,
      replacing: { arrangedByName: null, message: null },
    });
    renderPage();
    const banner = await screen.findByRole('region', {
      name: 'Você entrou no lugar de alguém que pediu troca',
    });
    expect(within(banner).queryByText(/Quem organizou/)).toBeNull();
    expect(within(banner).queryByRole('blockquote')).toBeNull();
  });

  it('names the new spot on a moved Assignment they still serve (#1608)', async () => {
    api.getAssignmentDetail.mockResolvedValue({
      ...DETAIL,
      swapRequest: { ...OPEN, status: 'covered' },
    });
    renderPage();
    expect(
      await screen.findByText(
        'Swap request covered · your leader moved you to Teacher in Babies Room',
      ),
    ).toBeVisible();
    expect(
      screen.getByText('You serve as Teacher in Babies Room, Kids ministry.'),
    ).toBeVisible();
    expect(screen.getByText('You')).toBeVisible();
  });

  it('says Você saiu desta escala in pt-BR, without Você serve como or the Você badge', async () => {
    overwriteGetLocale(() => 'pt-BR');
    api.getAssignmentDetail.mockResolvedValue(LEFT);
    renderPage();
    const banner = await screen.findByRole('region', {
      name: 'Você saiu desta escala',
    });
    expect(
      within(banner).getByText('Mensagem do líder: Boa viagem'),
    ).toBeVisible();
    expect(screen.queryByText(/Você serve como/)).toBeNull();
    expect(screen.queryByText('Você')).toBeNull();
  });

  it('offers Ask to swap again after a withdrawn request', async () => {
    api.getAssignmentDetail.mockResolvedValue({
      ...DETAIL,
      swapRequest: { ...OPEN, status: 'withdrawn' },
    });
    renderPage();
    expect(
      await screen.findByRole('button', { name: 'Ask to swap' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Swap request/)).toBeNull();
  });

  it('withdraws after one short confirm and returns to the no-request state', async () => {
    api.getAssignmentDetail
      .mockResolvedValueOnce({ ...DETAIL, swapRequest: OPEN })
      .mockResolvedValue(DETAIL);
    api.withdrawSwapRequest.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderPage();
    await user.click(
      await screen.findByRole('button', { name: 'Withdraw request' }),
    );
    expect(
      screen.getByRole('alertdialog', { name: 'Withdraw your swap request?' }),
    ).toBeVisible();
    expect(api.withdrawSwapRequest).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Withdraw' }));
    await waitFor(() =>
      expect(api.withdrawSwapRequest).toHaveBeenCalledWith('a-1'),
    );
    expect(
      await screen.findByRole('button', { name: 'Ask to swap' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Swap request sent')).not.toBeInTheDocument();
  });

  it('keeps the request when the withdraw confirm is dismissed', async () => {
    api.getAssignmentDetail.mockResolvedValue({ ...DETAIL, swapRequest: OPEN });
    const user = userEvent.setup();
    renderPage();
    await user.click(
      await screen.findByRole('button', { name: 'Withdraw request' }),
    );
    await user.click(screen.getByRole('button', { name: 'Keep request' }));
    expect(api.withdrawSwapRequest).not.toHaveBeenCalled();
    expect(
      screen.getByRole('region', { name: 'Swap request sent' }),
    ).toBeVisible();
  });

  it.each([
    [409, 'SWAP_REQUEST_NOT_OPEN'],
    [404, 'NOT_FOUND'],
    [403, 'ASSIGNMENT_ACCESS_DENIED'],
  ])('refetches the current state when the request was already closed (%i %s)', async (status, code) => {
    // A cover still inside its Undo window keeps reading as sent.
    api.getAssignmentDetail.mockResolvedValue({ ...DETAIL, swapRequest: OPEN });
    api.withdrawSwapRequest.mockRejectedValue(
      new AxiosError('refused', String(status), undefined, undefined, {
        status,
        data: { error: code, message: 'closed' },
        statusText: '',
        headers: {},
        config: { headers: new AxiosHeaders() },
      }),
    );
    const user = userEvent.setup();
    renderPage();
    await user.click(
      await screen.findByRole('button', { name: 'Withdraw request' }),
    );
    await user.click(screen.getByRole('button', { name: 'Withdraw' }));
    await waitFor(() =>
      expect(api.getAssignmentDetail).toHaveBeenCalledTimes(2),
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('shows the server message and refetches when the request is refused', async () => {
    api.getAssignmentDetail.mockResolvedValue(DETAIL);
    api.raiseSwapRequest.mockRejectedValue(
      new AxiosError('conflict', '409', undefined, undefined, {
        status: 409,
        data: {
          error: 'SWAP_REQUEST_SHIFT_STARTED',
          message: 'This Shift has already started.',
        },
        statusText: '',
        headers: {},
        config: { headers: new AxiosHeaders() },
      }),
    );
    const user = userEvent.setup();
    renderPage();
    await sendWithReason(user);
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'This Shift has already started.',
      ),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(api.getAssignmentDetail).toHaveBeenCalledTimes(2),
    );
  });

  it('keeps the sheet open with the server message on a refused reason', async () => {
    api.getAssignmentDetail.mockResolvedValue(DETAIL);
    api.raiseSwapRequest.mockRejectedValue(
      new AxiosError('bad', '400', undefined, undefined, {
        status: 400,
        data: {
          error: 'SWAP_REQUEST_REASON_TOO_SHORT',
          message: 'The reason needs at least 10 characters.',
        },
        statusText: '',
        headers: {},
        config: { headers: new AxiosHeaders() },
      }),
    );
    const user = userEvent.setup();
    renderPage();
    await sendWithReason(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The reason needs at least 10 characters.',
    );
    expect(screen.getByRole('dialog')).toBeVisible();
  });

  it.each([
    [404, 'NOT_FOUND', 'We could not find what you asked for.'],
    [403, 'ASSIGNMENT_ACCESS_DENIED', 'You have no access to this.'],
  ])('closes the sheet, says it was not found and refetches when the Assignment is gone or no longer theirs (%i %s)', async (status, code, message) => {
    api.getAssignmentDetail.mockResolvedValue(DETAIL);
    api.raiseSwapRequest.mockRejectedValue(
      new AxiosError('refused', String(status), undefined, undefined, {
        status,
        data: { error: code, message },
        statusText: '',
        headers: {},
        config: { headers: new AxiosHeaders() },
      }),
    );
    const user = userEvent.setup();
    renderPage();
    await sendWithReason(user);
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledExactlyOnceWith(
        'We could not find what you asked for.',
      ),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(api.getAssignmentDetail).toHaveBeenCalledTimes(2),
    );
  });

  it('asks in pt-BR: the reason, who sees it and the calm confirmation', async () => {
    overwriteGetLocale(() => 'pt-BR');
    api.getAssignmentDetail.mockResolvedValue(DETAIL);
    const user = userEvent.setup();
    renderPage();
    await user.click(
      await screen.findByRole('button', { name: 'Pedir troca' }),
    );
    await user.type(
      screen.getByLabelText('Por que você não pode servir?'),
      'Consulta médica',
    );
    expect(screen.getByText('Só os líderes do ministério veem.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(
      screen.getByText(
        'Isso avisa Ana Leader. Você continua escalado até Ana Leader mudar a escala.',
      ),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Voltar' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Enviar pedido' })).toBeVisible();
  });

  it('shows the sent banner and Desistir do pedido in pt-BR', async () => {
    overwriteGetLocale(() => 'pt-BR');
    api.getAssignmentDetail.mockResolvedValue({ ...DETAIL, swapRequest: OPEN });
    renderPage();
    expect(
      await screen.findByRole('region', { name: 'Pedido de troca enviado' }),
    ).toBeVisible();
    expect(
      screen.getByText('Você continua escalado até Ana Leader mudar a escala.'),
    ).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Desistir do pedido' }),
    ).toBeVisible();
  });

  it('shows the stale-link message with a way back on 404', async () => {
    api.getAssignmentDetail.mockRejectedValue(
      new AxiosError('nf', '404', undefined, undefined, {
        status: 404,
        data: {},
        statusText: '',
        headers: {},
        config: { headers: new AxiosHeaders() },
      }),
    );
    renderPage();
    expect(
      await screen.findByText('This shift is no longer on your schedule.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Back to my schedule' }),
    ).toHaveAttribute('href', '/app/my-schedule');
  });

  it('renders in pt-BR', async () => {
    overwriteGetLocale(() => 'pt-BR');
    api.getAssignmentDetail.mockResolvedValue(DETAIL);
    renderPage();
    expect(
      await screen.findByRole('link', { name: 'Ver escala completa' }),
    ).toBeInTheDocument();
    expect(screen.getByText('1 vaga em aberto')).toBeInTheDocument();
    expect(screen.getByText('Líder do ministério')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('Você')).toBeInTheDocument());
  });

  it('says a failed read is on our side, not the connection, in pt-BR', async () => {
    overwriteGetLocale(() => 'pt-BR');
    api.getAssignmentDetail.mockRejectedValue(
      new AxiosError('bad', '400', undefined, undefined, {
        status: 400,
        data: {},
        statusText: '',
        headers: {},
        config: { headers: new AxiosHeaders() },
      }),
    );
    renderPage();
    expect(
      await screen.findByText(
        'Não foi possível carregar este turno. O problema é do nosso lado; tente de novo em instantes.',
      ),
    ).toBeInTheDocument();
  });

  it('pt-BR stale message', async () => {
    overwriteGetLocale(() => 'pt-BR');
    api.getAssignmentDetail.mockRejectedValue(
      new AxiosError('nf', '404', undefined, undefined, {
        status: 404,
        data: {},
        statusText: '',
        headers: {},
        config: { headers: new AxiosHeaders() },
      }),
    );
    renderPage();
    expect(
      await screen.findByText('Este turno não está mais na sua escala.'),
    ).toBeInTheDocument();
  });
});

describe('loading states', () => {
  it('shows its skeleton only after the pending delay on first load', async () => {
    api.getAssignmentDetail.mockReturnValue(new Promise(() => {}));
    renderWithProviders(<AssignmentDetailPage assignmentId="a-1" />, {
      churchTimezone: 'America/Sao_Paulo',
      queryClient: new QueryClient(),
    });
    const region = screen.getByRole('status', {
      name: m.assignment_detail_loading(),
    });
    expect(region).toHaveAttribute('aria-busy', 'true');
    expect(region).toBeEmptyDOMElement();
    await waitFor(() =>
      expect(region.querySelector('[data-slot="skeleton"]')).not.toBeNull(),
    );
  });

  it('keeps the shown data, with no skeleton, while a refetch is in flight', async () => {
    const queryClient = new QueryClient();
    api.getAssignmentDetail.mockResolvedValue(DETAIL);
    renderWithProviders(<AssignmentDetailPage assignmentId="a-1" />, {
      churchTimezone: 'America/Sao_Paulo',
      queryClient: queryClient,
    });
    expect(await screen.findByText('Sunday Service')).toBeVisible();
    api.getAssignmentDetail.mockClear();
    api.getAssignmentDetail.mockReturnValue(new Promise(() => {}));
    void queryClient.invalidateQueries();
    await waitFor(() =>
      expect(api.getAssignmentDetail).toHaveBeenCalledTimes(1),
    );
    expect(screen.getByText('Sunday Service')).toBeVisible();
    expect(
      screen.queryByRole('status', { name: m.assignment_detail_loading() }),
    ).toBeNull();
  });
});

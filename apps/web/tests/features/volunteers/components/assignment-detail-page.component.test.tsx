import { m } from '@church/i18n/messages';
import { overwriteGetLocale } from '@church/i18n/runtime';
import { QueryClient } from '@tanstack/react-query';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AssignmentDetailPage } from '@/features/volunteers/components/assignment-detail-page';
import type { GetAssignmentDetail200 } from '@/infrastructure/api/churchAPI.schemas';
import { renderWithProviders } from '@/tests/setup/render';

const api = vi.hoisted(() => ({
  getAssignmentDetail: vi.fn(),
  raiseSwapRequest: vi.fn(),
  withdrawSwapRequest: vi.fn(),
}));
vi.mock('@/utils/api-instances', () => ({ volunteerApi: api }));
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
        { name: 'Maria L.', isYou: true },
        { name: 'Joao P.', isYou: false },
      ],
      openCount: 1,
    },
  ],
  swapRequest: null,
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

  it('opens the swap sheet with hint, prompt, limit and the stays-line, then sends', async () => {
    api.getAssignmentDetail.mockResolvedValue(DETAIL);
    api.raiseSwapRequest.mockResolvedValue({});
    const user = userEvent.setup();
    renderPage();
    await user.click(
      await screen.findByRole('button', { name: 'Ask to swap' }),
    );
    expect(
      screen.getByText(
        'Find someone to take your place first, then tell your leader who.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Who will take your place?')).toBeVisible();
    expect(screen.getByText('Optional · 0 / 500 characters')).toBeVisible();
    expect(
      screen.getByText('Your Assignment stays until your leader changes it.'),
    ).toBeVisible();
    await user.type(screen.getByLabelText('Who will take your place?'), 'Joao');
    await user.click(screen.getByRole('button', { name: 'Send request' }));
    await waitFor(() =>
      expect(api.raiseSwapRequest).toHaveBeenCalledWith('a-1', {
        note: 'Joao',
      }),
    );
  });

  it('busies only the send button while the swap request is in flight', async () => {
    api.getAssignmentDetail.mockResolvedValue(DETAIL);
    api.raiseSwapRequest.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    renderPage();
    await user.click(
      await screen.findByRole('button', { name: 'Ask to swap' }),
    );
    await user.click(screen.getByRole('button', { name: 'Send request' }));
    const sending = await screen.findByRole('button', { name: /Sending/ });
    expect(sending).toBeDisabled();
    expect(sending.querySelector('svg.animate-spin')).not.toBeNull();
    expect(screen.getByLabelText('Who will take your place?')).toBeEnabled();
    expect(screen.getByText('Sunday Service')).toBeVisible();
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

  it('shows the waiting state with the note and hides the entry while a request is open', async () => {
    api.getAssignmentDetail.mockResolvedValue({
      ...DETAIL,
      swapRequest: {
        id: 's-1',
        status: 'open',
        note: 'Joao will cover',
        reply: null,
        raisedAt: '2026-10-01T10:00:00.000Z',
        keptAt: null,
      },
    });
    renderPage();
    expect(
      await screen.findByText('Swap requested · waiting for your leader'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "You're still on the schedule until your leader confirms who covers.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Your note: Joao will cover')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Ask to swap' }),
    ).not.toBeInTheDocument();
  });

  it.each([
    ['covered', null, 'Swap request covered · your leader made the change'],
    ['kept', 'Please stay', 'Swap request kept · your leader kept you on'],
    ['expired', null, 'Swap request expired · the shift has started'],
  ] as const)('shows the %s state, with no note and no waiting line', async (status, reply, line) => {
    api.getAssignmentDetail.mockResolvedValue({
      ...DETAIL,
      swapRequest: {
        id: 's-1',
        status,
        note: 'Joao will cover',
        reply,
        raisedAt: '2026-10-01T10:00:00.000Z',
        keptAt: null,
      },
    });
    renderPage();
    expect(await screen.findByText(line)).toBeInTheDocument();
    expect(screen.queryByText(/waiting for your leader/)).toBeNull();
    expect(screen.queryByText(/still on the schedule/)).toBeNull();
    expect(screen.queryByText(/Your note/)).toBeNull();
    if (reply)
      expect(
        screen.getByText(`Reply from your leader: ${reply}`),
      ).toBeInTheDocument();
  });

  it('offers Ask to swap again straight after a kept request', async () => {
    api.getAssignmentDetail.mockResolvedValue({
      ...DETAIL,
      swapRequest: {
        id: 's-1',
        status: 'kept',
        note: null,
        reply: 'Please stay',
        raisedAt: '2026-10-01T10:00:00.000Z',
        keptAt: null,
      },
    });
    renderPage();
    expect(
      await screen.findByRole('button', { name: 'Ask to swap' }),
    ).toBeInTheDocument();
  });

  it('offers Ask to swap again after a withdrawn request', async () => {
    api.getAssignmentDetail.mockResolvedValue({
      ...DETAIL,
      swapRequest: {
        id: 's-1',
        status: 'withdrawn',
        note: null,
        reply: null,
        raisedAt: '2026-10-01T10:00:00.000Z',
        keptAt: null,
      },
    });
    renderPage();
    expect(
      await screen.findByRole('button', { name: 'Ask to swap' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Swap request/)).toBeNull();
  });

  const OPEN = {
    id: 's-1',
    status: 'open',
    note: 'Joao will cover',
    reply: null,
    raisedAt: '2026-10-01T10:00:00.000Z',
    keptAt: null,
  } as const;

  it('withdraws after one confirm and returns to the no-request state', async () => {
    api.getAssignmentDetail
      .mockResolvedValueOnce({ ...DETAIL, swapRequest: OPEN })
      .mockResolvedValue(DETAIL);
    api.withdrawSwapRequest.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderPage();
    await user.click(
      await screen.findByRole('button', { name: 'Withdraw request' }),
    );
    expect(api.withdrawSwapRequest).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Withdraw' }));
    await waitFor(() =>
      expect(api.withdrawSwapRequest).toHaveBeenCalledWith('a-1'),
    );
    expect(
      await screen.findByRole('button', { name: 'Ask to swap' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Swap requested · waiting for your leader'),
    ).not.toBeInTheDocument();
  });

  it('refetches the current state when the request was already closed', async () => {
    api.getAssignmentDetail
      .mockResolvedValueOnce({ ...DETAIL, swapRequest: OPEN })
      .mockResolvedValue({
        ...DETAIL,
        swapRequest: { ...OPEN, status: 'covered' },
      });
    api.withdrawSwapRequest.mockRejectedValue(
      new AxiosError('conflict', '409', undefined, undefined, {
        status: 409,
        data: { error: 'SWAP_REQUEST_NOT_OPEN', message: 'closed' },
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
    await user.click(
      await screen.findByRole('button', { name: 'Ask to swap' }),
    );
    await user.click(screen.getByRole('button', { name: 'Send request' }));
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

  it('closes the sheet and refetches when the Assignment is gone (404)', async () => {
    api.getAssignmentDetail.mockResolvedValue(DETAIL);
    api.raiseSwapRequest.mockRejectedValue(
      new AxiosError('nf', '404', undefined, undefined, {
        status: 404,
        data: {},
        statusText: '',
        headers: {},
        config: { headers: new AxiosHeaders() },
      }),
    );
    const user = userEvent.setup();
    renderPage();
    await user.click(
      await screen.findByRole('button', { name: 'Ask to swap' }),
    );
    await user.click(screen.getByRole('button', { name: 'Send request' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(api.getAssignmentDetail).toHaveBeenCalledTimes(2),
    );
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

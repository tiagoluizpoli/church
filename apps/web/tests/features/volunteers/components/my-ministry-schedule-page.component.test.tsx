import { m } from '@church/i18n/messages';
import { setLocale } from '@church/i18n/runtime';
import { QueryClient } from '@tanstack/react-query';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { AxiosError } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MyMinistrySchedulePage } from '@/features/volunteers/components/my-ministry-schedule-page';
import type { GetMinistrySchedule200 } from '@/infrastructure/api/churchAPI.schemas';
import { renderWithProviders } from '@/tests/setup/render';

const api = vi.hoisted(() => ({ getMinistrySchedule: vi.fn() }));
vi.mock('@/utils/api-instances', () => ({ volunteerApi: api }));
vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    children,
    className,
  }: {
    to: string;
    children: React.ReactNode;
    className?: string;
  }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}));

const SCHEDULE: GetMinistrySchedule200 = {
  ministryId: 'kids',
  ministryName: 'Kids',
  cycleId: 'october',
  cycleName: 'Outubro 2026',
  published: true,
  events: [
    {
      eventId: 'sunday',
      title: 'Sunday Service',
      start: '2027-10-10T12:00:00.000Z',
      end: '2027-10-10T14:00:00.000Z',
      cancelled: false,
      assignmentCount: 1,
      rows: [
        {
          shiftId: 'shift-1',
          shiftStart: '2027-10-10T12:00:00.000Z',
          shiftEnd: '2027-10-10T13:00:00.000Z',
          shiftLabel: 'Morning',
          sectorName: 'Babies Room',
          roleName: 'Teacher',
          cancelled: false,
          volunteerDisplayName: 'Alice T.',
          isYou: false,
        },
        {
          shiftId: 'shift-1',
          shiftStart: '2027-10-10T12:00:00.000Z',
          shiftEnd: '2027-10-10T13:00:00.000Z',
          shiftLabel: 'Morning',
          sectorName: 'Kids Room',
          roleName: 'Teacher',
          cancelled: false,
          isYou: false,
        },
      ],
    },
  ],
};

function renderPage() {
  return renderWithProviders(
    <MyMinistrySchedulePage ministryId="kids" cycleId="october" />,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
});
afterEach(() => setLocale('en'));

describe.each([
  'en',
  'pt-BR',
] as const)('MyMinistrySchedulePage (%s)', (locale) => {
  beforeEach(() => setLocale(locale));

  it('marks a cancelled Event once, and a cancelled Shift of a live one', async () => {
    const [event] = SCHEDULE.events;
    const rows = event.rows.map((row) => ({ ...row, cancelled: true }));
    api.getMinistrySchedule.mockResolvedValue({
      ...SCHEDULE,
      events: [
        { ...event, cancelled: true, rows },
        {
          ...event,
          eventId: 'night',
          title: 'Night Service',
          rows: rows.map((row) => ({ ...row, shiftLabel: 'Evening' })),
        },
      ],
    });
    renderPage();

    const title = await screen.findByText('Sunday Service');
    expect(title.className).toContain('line-through');
    expect(screen.getByText('Night Service').className).not.toContain(
      'line-through',
    );
    expect(
      screen.getByRole('heading', { level: 4, name: /Evening/ }).className,
    ).toContain('line-through');
    expect(screen.getAllByText(m.event_status_cancelled())).toHaveLength(2);
  });

  it('renders Events, Shifts, names and Open places without confirmation state', async () => {
    api.getMinistrySchedule.mockResolvedValue(SCHEDULE);
    renderPage();

    expect(await screen.findByText('Sunday Service')).toBeTruthy();
    expect(screen.getByText(/Morning/)).toBeTruthy();
    expect(
      screen.getByText(
        m.my_schedule_ministry_sector_role({
          sector: 'Babies Room',
          role: 'Teacher',
        }),
      ),
    ).toBeTruthy();
    expect(screen.getByText('Alice T.')).toBeTruthy();
    expect(screen.getByText(m.my_schedule_ministry_open_one())).toBeTruthy();
    expect(screen.queryByText(/confirmed|pending|declined/i)).toBeNull();
    expect(api.getMinistrySchedule).toHaveBeenCalledWith('kids', {
      cycleId: 'october',
    });
  });

  it("shows an unlabelled Shift's time in the Church Timezone", async () => {
    const [event] = SCHEDULE.events;
    api.getMinistrySchedule.mockResolvedValue({
      ...SCHEDULE,
      events: [
        {
          ...event,
          rows: event.rows.map((row) => ({ ...row, shiftLabel: null })),
        },
      ],
    });
    renderWithProviders(
      <MyMinistrySchedulePage ministryId="kids" cycleId="october" />,
      { churchTimezone: 'America/Sao_Paulo' },
    );

    // 12:00Z–13:00Z is 09:00–10:00 in São Paulo, as on the Assignment page.
    expect(
      await screen.findByRole('heading', { level: 4, name: '09:00–10:00' }),
    ).toBeTruthy();
  });

  it('groups rows per Shift, not per Event time block', async () => {
    const [first] = SCHEDULE.events;
    const [row] = first?.rows ?? [];
    if (!first || !row) throw new Error('fixture');
    api.getMinistrySchedule.mockResolvedValue({
      ...SCHEDULE,
      events: [
        {
          ...first,
          rows: [row, { ...row, shiftId: 'shift-2', shiftLabel: 'Late' }],
        },
      ],
    });
    renderPage();
    expect(await screen.findByText(/Morning/)).toBeTruthy();
    expect(screen.getByText(/Late/)).toBeTruthy();
  });

  it('says the schedule is not published yet', async () => {
    api.getMinistrySchedule.mockResolvedValue({
      ...SCHEDULE,
      published: false,
      events: [],
    });
    renderPage();
    expect(
      await screen.findByText(m.my_schedule_ministry_unpublished()),
    ).toBeTruthy();
    expect(
      screen.getByRole('link', { name: m.nav_my_schedule() }),
    ).toHaveAttribute('href', '/app/my-schedule');
  });

  it('shows the neutral message on the concealed-scope 404', async () => {
    api.getMinistrySchedule.mockRejectedValue(
      new AxiosError('nope', '404', undefined, undefined, {
        status: 404,
      } as never),
    );
    renderPage();
    expect(
      await screen.findByText(m.my_schedule_ministry_unavailable()),
    ).toBeTruthy();
    // A refusal cannot be retried, but it still leads back.
    expect(
      screen.queryByRole('button', { name: m.schedules_retry() }),
    ).toBeNull();
    expect(
      screen.getByRole('link', { name: m.nav_my_schedule() }),
    ).toHaveAttribute('href', '/app/my-schedule');
  });

  it('offers a retry and the way back when the load fails', async () => {
    api.getMinistrySchedule.mockRejectedValueOnce(new Error('offline'));
    api.getMinistrySchedule.mockResolvedValue(SCHEDULE);
    renderPage();
    expect(
      await screen.findByText(m.my_schedule_ministry_load_failed()),
    ).toBeTruthy();
    expect(
      screen.getByRole('link', { name: m.nav_my_schedule() }),
    ).toHaveAttribute('href', '/app/my-schedule');
    fireEvent.click(screen.getByRole('button', { name: m.schedules_retry() }));
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Kids · Outubro 2026',
      }),
    ).toBeTruthy();
  });
});

describe('MyMinistrySchedulePage layout', () => {
  it('heads each Event in the My schedule day and time format, with a way back', async () => {
    api.getMinistrySchedule.mockResolvedValue(SCHEDULE);
    renderWithProviders(
      <MyMinistrySchedulePage ministryId="kids" cycleId="october" />,
      { churchTimezone: 'America/Sao_Paulo' },
    );
    // The suite renders in pt-BR, the shipped default.
    expect(await screen.findByText('dom 10 out · 09:00–11:00')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Minha escala' })).toHaveAttribute(
      'href',
      '/app/my-schedule',
    );
  });
});

describe('MyMinistrySchedulePage your shifts', () => {
  const [event] = SCHEDULE.events;
  const [alice, open] = event.rows;
  const mine = {
    ...alice,
    volunteerDisplayName: 'Rafael M.',
    isYou: true,
    assignmentId: 'assignment-1',
  };

  it('lists your shifts first, each linking to its Assignment', async () => {
    api.getMinistrySchedule.mockResolvedValue({
      ...SCHEDULE,
      events: [{ ...event, rows: [mine, open] }],
    });
    renderPage();

    const yours = await screen.findByRole('region', {
      name: m.my_schedule_ministry_yours_heading(),
    });
    expect(
      within(yours).getByRole('link', { name: /Sunday Service/ }),
    ).toHaveAttribute('href', '/app/my-schedule/$assignmentId');
    // In the full schedule your name is marked, not only listed.
    const you = screen.getByText('Rafael M.', { selector: '[aria-current]' });
    expect(you).toHaveTextContent(m.assignment_roster_you());
  });

  it('leaves the section out when you serve in none of it', async () => {
    api.getMinistrySchedule.mockResolvedValue(SCHEDULE);
    renderPage();

    expect(await screen.findByText('Sunday Service')).toBeTruthy();
    expect(
      screen.queryByRole('region', {
        name: m.my_schedule_ministry_yours_heading(),
      }),
    ).toBeNull();
  });

  it('names a Sector · Role once, with its people inline and open places counted', async () => {
    api.getMinistrySchedule.mockResolvedValue({
      ...SCHEDULE,
      events: [
        {
          ...event,
          rows: [
            alice,
            { ...alice, volunteerDisplayName: 'Bruno D.' },
            { ...open, sectorName: alice.sectorName },
            { ...open, sectorName: alice.sectorName },
          ],
        },
      ],
    });
    renderPage();

    const line = (await screen.findByText('Alice T.')).closest('li');
    expect(line).toHaveTextContent(
      `Babies Room · TeacherAlice T., Bruno D. · ${m.my_schedule_ministry_open_many({ count: 2 })}`,
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });

  it('goes back to the shift you came from', async () => {
    api.getMinistrySchedule.mockResolvedValue(SCHEDULE);
    renderWithProviders(
      <MyMinistrySchedulePage
        ministryId="kids"
        cycleId="october"
        fromAssignmentId="assignment-1"
      />,
    );

    expect(
      await screen.findByRole('link', {
        name: m.my_schedule_ministry_back_to_shift(),
      }),
    ).toHaveAttribute('href', '/app/my-schedule/$assignmentId');
    expect(
      screen.queryByRole('link', { name: m.nav_my_schedule() }),
    ).toBeNull();
  });

  it('folds an Event that already happened', async () => {
    api.getMinistrySchedule.mockResolvedValue({
      ...SCHEDULE,
      events: [
        {
          ...event,
          start: '2020-01-05T12:00:00.000Z',
          end: '2020-01-05T14:00:00.000Z',
        },
      ],
    });
    renderPage();

    const title = await screen.findByText('Sunday Service');
    expect(title.closest('details')).not.toHaveAttribute('open');
    expect(screen.getByText(m.my_schedule_ministry_past())).toBeTruthy();
  });

  it('says when a published schedule has nothing in it', async () => {
    api.getMinistrySchedule.mockResolvedValue({ ...SCHEDULE, events: [] });
    renderPage();

    expect(
      await screen.findByText(m.my_schedule_ministry_no_events()),
    ).toBeTruthy();
  });
});

describe('loading states', () => {
  it('shows its skeleton only after the pending delay on first load', async () => {
    api.getMinistrySchedule.mockReturnValue(new Promise(() => {}));
    renderWithProviders(
      <MyMinistrySchedulePage ministryId="kids" cycleId="october" />,
      { queryClient: new QueryClient() },
    );
    const region = screen.getByRole('status', {
      name: m.my_schedule_ministry_loading(),
    });
    expect(region).toHaveAttribute('aria-busy', 'true');
    expect(region).toBeEmptyDOMElement();
    await waitFor(() =>
      expect(region.querySelector('[data-slot="skeleton"]')).not.toBeNull(),
    );
  });

  it('keeps the shown data, with no skeleton, while a refetch is in flight', async () => {
    const queryClient = new QueryClient();
    api.getMinistrySchedule.mockResolvedValue(SCHEDULE);
    renderWithProviders(
      <MyMinistrySchedulePage ministryId="kids" cycleId="october" />,
      { queryClient: queryClient },
    );
    expect(await screen.findByText('Sunday Service')).toBeVisible();
    api.getMinistrySchedule.mockClear();
    api.getMinistrySchedule.mockReturnValue(new Promise(() => {}));
    void queryClient.invalidateQueries();
    await waitFor(() =>
      expect(api.getMinistrySchedule).toHaveBeenCalledTimes(1),
    );
    expect(screen.getByText('Sunday Service')).toBeVisible();
    expect(
      screen.queryByRole('status', { name: m.my_schedule_ministry_loading() }),
    ).toBeNull();
  });
});

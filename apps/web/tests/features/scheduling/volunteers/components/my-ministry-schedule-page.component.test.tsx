import { m } from '@church/i18n/messages';
import { setLocale } from '@church/i18n/runtime';
import { QueryClient } from '@tanstack/react-query';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { AxiosError } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MyMinistrySchedulePage } from '@/features/scheduling/volunteers/components/my-ministry-schedule-page';
import type { GetMinistrySchedule200 } from '@/infrastructure/api/churchAPI.schemas';
import { renderWithProviders } from '@/tests/setup/render';

const api = vi.hoisted(() => ({ getMinistrySchedule: vi.fn() }));
vi.mock('@/utils/api-instances', () => ({ volunteerApi: api }));
vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    children,
    className,
    ref,
  }: {
    to: string;
    children: React.ReactNode;
    className?: string;
    ref?: React.Ref<HTMLAnchorElement>;
  }) => (
    <a href={to} className={className} ref={ref}>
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
  counts: { yourShifts: 0, events: 1, openPlaces: 1, people: 1 },
  options: {
    dates: [
      {
        eventId: 'sunday',
        title: 'Sunday Service',
        start: '2027-10-10T12:00:00.000Z',
      },
    ],
    sectors: [
      { id: 'babies', name: 'Babies Room' },
      { id: 'kids-room', name: 'Kids Room' },
    ],
  },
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
          sectorId: 'babies',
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
          sectorId: 'kids-room',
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
      screen.getByRole('heading', { level: 3, name: /Evening/ }).className,
    ).toContain('line-through');
    expect(screen.getAllByText(m.event_status_cancelled())).toHaveLength(2);
  });

  it('renders Events, Shifts, names and Open places without confirmation state', async () => {
    api.getMinistrySchedule.mockResolvedValue(SCHEDULE);
    renderPage();

    expect(await screen.findByText('Sunday Service')).toBeTruthy();
    expect(screen.getByText(/Morning/)).toBeTruthy();
    // Each Sector heads its Roles; the open place is counted, not listed.
    expect(screen.getByText('Babies Room')).toBeTruthy();
    expect(screen.getByText('Alice T.').closest('li')).toHaveTextContent(
      'Teacher Alice T.',
    );
    expect(screen.getByText('Kids Room')).toBeTruthy();
    expect(screen.getByText(m.assignment_roster_open_one())).toBeTruthy();
    expect(screen.queryByText(/confirmed|pending|declined/i)).toBeNull();
    expect(api.getMinistrySchedule).toHaveBeenCalledWith('kids', {
      cycleId: 'october',
    });
  });

  it('reads a place whose Person deleted their account as Conta excluída, filled', async () => {
    const [event] = SCHEDULE.events;
    const [alice, open] = event.rows;
    api.getMinistrySchedule.mockResolvedValue({
      ...SCHEDULE,
      events: [
        { ...event, rows: [{ ...alice, volunteerDisplayName: null }, open] },
      ],
    });
    renderPage();

    const name = await screen.findByText(m.person_deleted_account());
    expect(name.closest('li')).toHaveTextContent(
      `Teacher ${m.person_deleted_account()}`,
    );
    expect(name).toHaveClass('text-muted-foreground');
    expect(name.closest('a')).toBeNull();
    expect(screen.queryByText('Alice T.')).toBeNull();
    // Still filled: the one open place is Kids Room's, as before.
    expect(screen.getAllByText(m.assignment_roster_open_one())).toHaveLength(1);
  });

  it('does not call an Event unstaffed when deleted accounts fill its places', async () => {
    const [event] = SCHEDULE.events;
    api.getMinistrySchedule.mockResolvedValue({
      ...SCHEDULE,
      events: [
        {
          ...event,
          rows: event.rows.map((row) => ({
            ...row,
            volunteerDisplayName: null,
          })),
        },
      ],
    });
    renderPage();

    expect(await screen.findAllByText(m.person_deleted_account())).toHaveLength(
      2,
    );
    expect(
      screen.queryByText(m.my_schedule_ministry_unstaffed(), { exact: false }),
    ).toBeNull();
    expect(screen.queryByText(m.assignment_roster_open_one())).toBeNull();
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
    // One Shift: its time heads the card instead of a heading of its own.
    expect(await screen.findByText('09:00–10:00')).toBeTruthy();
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
  it('heads each date with the My schedule day format and its Shift times, with a way back', async () => {
    api.getMinistrySchedule.mockResolvedValue(SCHEDULE);
    renderWithProviders(
      <MyMinistrySchedulePage ministryId="kids" cycleId="october" />,
      { churchTimezone: 'America/Sao_Paulo' },
    );
    // The suite renders in pt-BR, the shipped default.
    expect(await screen.findByText('dom 10 out')).toBeTruthy();
    // The Shift times, not the Event's 09:00–11:00 span (a labelled Shift repeats its time).
    expect(screen.getAllByText('09:00–10:00').length).toBeGreaterThan(0);
    expect(screen.queryByText(/09:00–11:00/)).toBeNull();
    expect(screen.getByRole('link', { name: 'Minha escala' })).toHaveAttribute(
      'href',
      '/app/my-schedule',
    );
  });
});

describe('MyMinistrySchedulePage month view', () => {
  const [event] = SCHEDULE.events;
  const [alice, open] = event.rows;
  const mine = {
    ...alice,
    volunteerDisplayName: 'Rafael M.',
    isYou: true,
    assignmentId: 'assignment-1',
  };

  it('marks your name in its date and links to your shift', async () => {
    api.getMinistrySchedule.mockResolvedValue({
      ...SCHEDULE,
      events: [{ ...event, rows: [mine, open] }],
    });
    renderPage();

    // The name stands alone (marked current), the "You" badge right after it.
    const you = await screen.findByText('Rafael M.', {
      selector: '[aria-current]',
    });
    expect(you.nextElementSibling).toHaveTextContent(m.assignment_roster_you());
    expect(
      screen.getByRole('link', { name: m.my_schedule_ministry_see_shift() }),
    ).toHaveAttribute('href', '/app/my-schedule/$assignmentId');
  });

  it('shows the server counts in the header', async () => {
    api.getMinistrySchedule.mockResolvedValue({
      ...SCHEDULE,
      counts: { yourShifts: 2, events: 9, openPlaces: 41, people: 17 },
    });
    renderPage();

    expect(
      await screen.findByTestId('ministry-schedule-open-chip'),
    ).toHaveTextContent(`${m.my_schedule_ministry_count_open()}41`);
    expect(
      screen.getByTestId('ministry-schedule-yours-chip'),
    ).toHaveTextContent('2');
    expect(
      screen.getByTestId('ministry-schedule-dates-chip'),
    ).toHaveTextContent('9');
    expect(
      screen.getByTestId('ministry-schedule-people-chip'),
    ).toHaveTextContent('17');
  });

  it('names a Role once, with its people inline and open places counted', async () => {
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
      `Teacher Alice T., Bruno D. · ${m.assignment_roster_open_other({ count: 2 })}`,
    );
  });

  it('says a date nobody serves yet in one line', async () => {
    api.getMinistrySchedule.mockResolvedValue({
      ...SCHEDULE,
      events: [{ ...event, rows: [open, open] }],
    });
    renderPage();

    expect(
      await screen.findByText(
        `${m.my_schedule_ministry_unstaffed()} · ${m.assignment_roster_open_other({ count: 2 })}`,
      ),
    ).toBeTruthy();
  });

  it('asks the server for the filters, keeping the way back out of them', async () => {
    api.getMinistrySchedule.mockResolvedValue(SCHEDULE);
    renderWithProviders(
      <MyMinistrySchedulePage
        ministryId="kids"
        cycleId="october"
        filters={{ sectorId: 'babies', mine: true, search: 'Ana' }}
      />,
    );

    expect(await screen.findByText('Sunday Service')).toBeTruthy();
    expect(api.getMinistrySchedule).toHaveBeenCalledWith('kids', {
      cycleId: 'october',
      sectorId: 'babies',
      mine: 'true',
      search: 'Ana',
    });
  });

  it('turns "Only my dates" on and off', async () => {
    const onFiltersChange = vi.fn();
    api.getMinistrySchedule.mockResolvedValue(SCHEDULE);
    const { rerender } = renderWithProviders(
      <MyMinistrySchedulePage
        ministryId="kids"
        cycleId="october"
        onFiltersChange={onFiltersChange}
      />,
    );

    const mine = await screen.findByRole('button', {
      name: m.my_schedule_ministry_filter_mine(),
    });
    expect(mine).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(mine);
    expect(onFiltersChange).toHaveBeenLastCalledWith({ mine: true });

    rerender(
      <MyMinistrySchedulePage
        ministryId="kids"
        cycleId="october"
        filters={{ mine: true }}
        onFiltersChange={onFiltersChange}
      />,
    );
    const pressed = await screen.findByRole('button', {
      name: m.my_schedule_ministry_filter_mine(),
      pressed: true,
    });
    fireEvent.click(pressed);
    expect(onFiltersChange).toHaveBeenLastCalledWith({ mine: undefined });
  });

  it('keeps "Only my dates" outside the filters a phone folds', async () => {
    api.getMinistrySchedule.mockResolvedValue(SCHEDULE);
    renderPage();
    const mine = await screen.findByRole('button', {
      name: m.my_schedule_ministry_filter_mine(),
    });
    expect(mine.closest('#ministry-schedule-more-filters')).toBeNull();
  });

  it('says when the filters match nothing, and clears them', async () => {
    const onFiltersChange = vi.fn();
    api.getMinistrySchedule.mockResolvedValue({ ...SCHEDULE, events: [] });
    renderWithProviders(
      <MyMinistrySchedulePage
        ministryId="kids"
        cycleId="october"
        filters={{ search: 'nobody' }}
        onFiltersChange={onFiltersChange}
      />,
    );

    expect(
      await screen.findByText(m.my_schedule_ministry_empty_filtered()),
    ).toBeTruthy();
    expect(screen.queryByText(m.my_schedule_ministry_no_events())).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: m.invitations_clear_filters() }),
    );
    expect(onFiltersChange).toHaveBeenCalledWith({});
  });

  it('goes back to the shift you came from from its own card, keeping the header first', async () => {
    const [event] = SCHEDULE.events;
    const [row] = event.rows;
    api.getMinistrySchedule.mockResolvedValue({
      ...SCHEDULE,
      events: [
        {
          ...event,
          rows: [{ ...row, isYou: true, assignmentId: 'assignment-1' }],
        },
      ],
    });
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    renderWithProviders(
      <MyMinistrySchedulePage
        ministryId="kids"
        cycleId="october"
        fromAssignmentId="assignment-1"
      />,
    );

    const back = await screen.findByRole('link', {
      name: m.my_schedule_ministry_back_to_shift(),
    });
    expect(back).toHaveAttribute('href', '/app/my-schedule/$assignmentId');
    // Brought on screen only if it starts below the fold.
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
    expect(back.closest('section')).toHaveTextContent('Sunday Service');
    expect(
      screen.queryByRole('link', { name: m.my_schedule_ministry_see_shift() }),
    ).toBeNull();
    // Above the header only the phone's way up remains.
    expect(
      screen.getByRole('link', { name: m.nav_my_schedule() }),
    ).toHaveAttribute('href', '/app/my-schedule');
  });

  it('folds who served on a date that already happened', async () => {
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

    // The heading stays outside the fold, so heading navigation still finds it.
    expect(
      await screen.findByRole('heading', { level: 2, name: /Sunday Service/ }),
    ).toBeTruthy();
    const fold = screen
      .getByText(m.my_schedule_ministry_past_show())
      .closest('details');
    expect(fold).not.toHaveAttribute('open');
    expect(fold).toContainElement(screen.getByText('Alice T.'));
  });

  it('marks the first date still ahead as the next one', async () => {
    api.getMinistrySchedule.mockResolvedValue({
      ...SCHEDULE,
      events: [
        {
          ...event,
          eventId: 'past',
          title: 'Past Service',
          start: '2020-01-05T12:00:00.000Z',
          end: '2020-01-05T14:00:00.000Z',
        },
        { ...event, eventId: 'next', title: 'Next Service' },
        { ...event, eventId: 'later', title: 'Later Service' },
      ],
    });
    renderPage();

    const marker = await screen.findByText(m.my_schedule_ministry_next());
    expect(marker.closest('section')).toHaveTextContent('Next Service');
    expect(screen.getAllByText(m.my_schedule_ministry_next())).toHaveLength(1);
  });

  it('keeps a live date with no places here as just its heading', async () => {
    api.getMinistrySchedule.mockResolvedValue({
      ...SCHEDULE,
      events: [{ ...event, rows: [] }],
    });
    renderPage();

    expect(
      await screen.findByRole('heading', { level: 2, name: /Sunday Service/ }),
    ).toBeTruthy();
    expect(
      screen.queryByText(m.my_schedule_ministry_unstaffed(), { exact: false }),
    ).toBeNull();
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

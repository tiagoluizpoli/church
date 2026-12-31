import { m } from '@church/i18n/messages';
import { parseInstant, resetClock, setTestClock } from '@lunalabs/time';
import {
  render as rtlRender,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement, ReactNode } from 'react';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { CycleCalendarTableRow } from '@/features/core/calendar/components/planning-admin/planning-admin.types';
import { PlanningEventCard } from '@/features/core/calendar/components/planning-admin/planning-event-card';
import { TimezoneProvider } from '@/shared/components/timezone-provider';
import { renderWithProviders } from '@/tests/setup/render';
import { chooseRowAction } from '@/tests/setup/row-actions-menu';

interface MockLinkProps {
  children: ReactNode;
  params?: Record<string, string>;
  'aria-label'?: string;
}

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, params, 'aria-label': label }: MockLinkProps) => (
    <a
      aria-label={label}
      href={`/app/cycles/${params?.cycleId}/events/${params?.eventId}`}
    >
      {children}
    </a>
  ),
}));

interface RenderInput {
  churchTimezone?: string;
}

function render(
  ui: ReactElement,
  { churchTimezone = 'UTC' }: RenderInput = {},
) {
  return rtlRender(
    <TimezoneProvider churchTimezone={churchTimezone}>{ui}</TimezoneProvider>,
  );
}

function rowWithTwoEventTimeBlocks(): CycleCalendarTableRow {
  return {
    eventId: 'event-1',
    title: 'Sunday Service',
    start: '2026-08-02T09:00:00Z',
    end: '2026-08-02T11:00:00Z',
    status: 'scheduled',
    isHidden: false,
    eventTimeBlocks: [
      {
        eventTimeBlockId: 'event-time-block-1',
        label: 'Worship',
        startTime: '2026-08-02T09:00:00Z',
        endTime: '2026-08-02T10:00:00Z',
        status: 'active',
        isHidden: false,
        isOnlyEventTimeBlockInEvent: false,
      },
      {
        eventTimeBlockId: 'event-time-block-2',
        label: 'Message',
        startTime: '2026-08-02T10:00:00Z',
        endTime: '2026-08-02T11:00:00Z',
        status: 'active',
        isHidden: false,
        isOnlyEventTimeBlockInEvent: false,
      },
    ],
  };
}

function oneEventTimeBlockRow(): CycleCalendarTableRow {
  return {
    eventId: 'event-2',
    title: 'Wednesday Service',
    start: '2026-08-05T19:00:00Z',
    end: '2026-08-05T21:00:00Z',
    status: 'scheduled',
    isHidden: false,
    eventTimeBlocks: [
      {
        eventTimeBlockId: 'event-time-block-3',
        label: 'Midweek',
        startTime: '2026-08-05T19:00:00Z',
        endTime: '2026-08-05T20:00:00Z',
        status: 'active',
        isHidden: false,
        isOnlyEventTimeBlockInEvent: true,
      },
    ],
  };
}

/** The items of the ⋯ menu naming `record`, as their text; none when the row has no menu. */
async function rowMenuItems(record: string): Promise<HTMLElement[]> {
  const trigger = screen.queryByRole('button', {
    name: m.row_actions_menu_label({ name: record }),
  });
  if (!trigger) return [];
  const user = userEvent.setup();
  await user.click(trigger);
  const items = await screen.findAllByRole('menuitem');
  const copies = items.map((item) => item.cloneNode(true) as HTMLElement);
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  return copies;
}

const textsOf = (items: HTMLElement[]) => items.map((item) => item.textContent);

function baseProps() {
  return {
    deleteEventTimeBlockPending: false,
    cycleId: 'cycle-1',
    onDeleteEventTimeBlockConfirm: vi.fn(),
  };
}

describe('PlanningEventCard affordances (US1)', () => {
  it('opens the nested Event page from the eye and keeps only the time block delete affordance when not read-only', async () => {
    render(
      <PlanningEventCard
        row={rowWithTwoEventTimeBlocks()}
        isReadOnly={false}
        canView
        cycleStart="2026-08-01"
        {...baseProps()}
      />,
    );

    expect(
      screen.getByRole('link', { name: 'Ver Sunday Service' }),
    ).toHaveAttribute('href', '/app/cycles/cycle-1/events/event-1');
    expect(
      screen.queryByRole('button', { name: /^Adicionar horário/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Editar horário Worship' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^Excluir dia/ }),
    ).not.toBeInTheDocument();
    const [remove] = await rowMenuItems('Sunday Service · Worship');
    expect(remove).toHaveTextContent('Excluir horário');
    expect(remove).not.toHaveAttribute('aria-disabled', 'true');
  });

  it("disables a time block's delete affordance when it is the only time block in the event", async () => {
    render(
      <PlanningEventCard
        row={oneEventTimeBlockRow()}
        isReadOnly={false}
        canView
        cycleStart="2026-08-01"
        {...baseProps()}
      />,
    );

    const [remove] = await rowMenuItems('Wednesday Service · Midweek');
    expect(remove).toHaveTextContent('Excluir horário');
    expect(remove).toHaveAttribute('aria-disabled', 'true');
  });

  it('renders none of the add/edit/delete affordances when read-only', () => {
    render(
      <PlanningEventCard
        row={rowWithTwoEventTimeBlocks()}
        isReadOnly
        canView={false}
        cycleStart="2026-08-01"
        {...baseProps()}
      />,
    );

    expect(
      screen.queryByRole('link', { name: /^Editar dia/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^Excluir dia/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^Delete eventTimeBlock/ }),
    ).not.toBeInTheDocument();
  });

  it('words the visible controls and the time block confirmation in pt-BR', async () => {
    render(
      <PlanningEventCard
        row={rowWithTwoEventTimeBlocks()}
        isReadOnly={false}
        canView
        cycleStart="2026-08-01"
        {...baseProps()}
      />,
    );
    const user = userEvent.setup();

    expect(
      screen.getByRole('link', { name: 'Ver Sunday Service' }),
    ).toBeVisible();
    await chooseRowAction({
      user,
      record: 'Sunday Service · Worship',
      action: 'Excluir horário',
    });
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Excluir este horário?')).toBeVisible();
    expect(
      within(dialog).getByText('Isso remove "Worship" do dia.'),
    ).toBeVisible();
  });

  it('calls onDeleteEventTimeBlockConfirm after confirming the delete-event-time-block dialog', async () => {
    const props = baseProps();
    render(
      <PlanningEventCard
        row={rowWithTwoEventTimeBlocks()}
        isReadOnly={false}
        canView
        cycleStart="2026-08-01"
        {...props}
      />,
    );

    const user = userEvent.setup();
    await chooseRowAction({
      user,
      record: 'Sunday Service · Worship',
      action: 'Excluir horário',
    });
    const dialog = await screen.findByRole('alertdialog');
    await user.click(
      within(dialog).getByRole('button', { name: 'Excluir horário' }),
    );

    expect(props.onDeleteEventTimeBlockConfirm).toHaveBeenCalledWith({
      eventId: 'event-1',
      eventTimeBlockId: 'event-time-block-1',
    });
  });

  it('keeps the delete-event-time-block confirm dialog open with a "Deleting…" label while the mutation is pending', async () => {
    const props = baseProps();
    const { rerender } = render(
      <PlanningEventCard
        row={rowWithTwoEventTimeBlocks()}
        isReadOnly={false}
        canView
        cycleStart="2026-08-01"
        {...props}
      />,
    );

    const user = userEvent.setup();
    await chooseRowAction({
      user,
      record: 'Sunday Service · Worship',
      action: 'Excluir horário',
    });
    const dialog = await screen.findByRole('alertdialog');
    await user.click(
      within(dialog).getByRole('button', { name: 'Excluir horário' }),
    );

    rerender(
      <TimezoneProvider churchTimezone="UTC">
        <PlanningEventCard
          row={rowWithTwoEventTimeBlocks()}
          isReadOnly={false}
          canView
          cycleStart="2026-08-01"
          {...props}
          deleteEventTimeBlockPending
        />
      </TimezoneProvider>,
    );

    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Excluindo…' })).toBeDisabled();

    rerender(
      <TimezoneProvider churchTimezone="UTC">
        <PlanningEventCard
          row={rowWithTwoEventTimeBlocks()}
          isReadOnly={false}
          canView
          cycleStart="2026-08-01"
          {...props}
        />
      </TimezoneProvider>,
    );

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});

/** `dom., 02/08 · 09:00 – 11:00`, a second day after the dash when the range
 * crosses one; a time block on its Event's day is its hours alone. */
function isTimeRangeText(content: string): boolean {
  const day = '[a-záçã]{3}\\.?, \\d{2}/\\d{2} · ';
  const time = '\\d{2}:\\d{2}';
  return new RegExp(`^(${day})?${time} – (${day})?${time}$`, 'i').test(content);
}

describe('PlanningEventCard timezone-aware formatting (US2)', () => {
  it("renders the Event's full span and a time block's time as dated instant ranges, with no raw ISO or arrow", () => {
    render(
      <PlanningEventCard
        row={rowWithTwoEventTimeBlocks()}
        isReadOnly={false}
        canView
        cycleStart="2026-08-01"
        {...baseProps()}
      />,
      { churchTimezone: 'UTC' },
    );

    const card = screen.getByTestId('planning-event-card');
    expect(within(card).getAllByText(isTimeRangeText).length).toBeGreaterThan(
      0,
    );
    expect(within(card).queryByText(/Z/)).not.toBeInTheDocument();
    expect(within(card).queryByText(/→/)).not.toBeInTheDocument();
  });

  it('changes the displayed date/time with the Church Timezone', () => {
    render(
      <PlanningEventCard
        row={rowWithTwoEventTimeBlocks()}
        isReadOnly={false}
        canView
        cycleStart="2026-08-01"
        {...baseProps()}
      />,
      { churchTimezone: 'UTC' },
    );
    const utcTimeRange = within(
      screen.getByTestId('planning-event-card'),
    ).getAllByText(isTimeRangeText)[0].textContent;

    render(
      <PlanningEventCard
        row={rowWithTwoEventTimeBlocks()}
        isReadOnly={false}
        canView
        cycleStart="2026-08-01"
        {...baseProps()}
      />,
      { churchTimezone: 'Pacific/Kiritimati' },
    );
    const cards = screen.getAllByTestId('planning-event-card');
    const kiritimatiTimeRange = within(cards[cards.length - 1]).getAllByText(
      isTimeRangeText,
    )[0].textContent;

    expect(kiritimatiTimeRange).not.toBe(utcTimeRange);
  });
});

describe('PlanningEventCard exact-string display under a non-UTC ambient TZ (#159)', () => {
  const ORIGINAL_TZ = process.env.TZ;

  beforeAll(() => {
    process.env.TZ = 'Pacific/Auckland';
  });

  afterAll(() => {
    process.env.TZ = ORIGINAL_TZ;
  });

  it('renders the Event day and each Shift/EventTimeBlock range as exact dd/MM/yyyy / HH:mm strings, driven by the Church Timezone param rather than the ambient TZ', () => {
    render(
      <PlanningEventCard
        row={rowWithTwoEventTimeBlocks()}
        isReadOnly={false}
        canView
        cycleStart="2026-08-01"
        {...baseProps()}
      />,
      { churchTimezone: 'UTC' },
    );

    const card = screen.getByTestId('planning-event-card');
    expect(
      within(card).getByText('dom., 02/08 · 09:00 – 11:00'),
    ).toBeInTheDocument();
    expect(within(card).getByText('09:00 – 10:00')).toBeInTheDocument();
    expect(within(card).getByText('10:00 – 11:00')).toBeInTheDocument();
  });
});

describe('PlanningEventCard review content', () => {
  it('shows a multi-day Event once with its full span, its location and an overnight block with its spillover date', () => {
    render(
      <PlanningEventCard
        row={{
          eventId: 'event-retreat',
          title: 'Youth retreat',
          location: 'Mountain camp',
          start: '2026-08-07T20:00:00Z',
          end: '2026-08-09T15:00:00Z',
          status: 'scheduled',
          isHidden: false,
          eventTimeBlocks: [
            {
              eventTimeBlockId: 'block-vigil',
              label: 'Night vigil',
              startTime: '2026-08-07T22:00:00Z',
              endTime: '2026-08-08T02:00:00Z',
              status: 'active',
              isHidden: false,
              isOnlyEventTimeBlockInEvent: false,
            },
            {
              eventTimeBlockId: 'block-closing',
              label: 'Closing',
              startTime: '2026-08-09T13:00:00Z',
              endTime: '2026-08-09T15:00:00Z',
              status: 'active',
              isHidden: false,
              isOnlyEventTimeBlockInEvent: false,
            },
          ],
        }}
        isReadOnly
        canView={false}
        cycleStart="2026-08-01"
        {...baseProps()}
      />,
      { churchTimezone: 'UTC' },
    );

    const card = screen.getByTestId('planning-event-card');
    expect(within(card).getByText('Youth retreat')).toBeInTheDocument();
    expect(
      within(card).getByText(
        m.cycle_review_location({ location: 'Mountain camp' }),
      ),
    ).toBeInTheDocument();
    expect(
      within(card).getByText('sex., 07/08 · 20:00 – dom., 09/08 · 15:00'),
    ).toBeInTheDocument();
    expect(
      within(card).getByText('sex., 07/08 · 22:00 – sáb., 08/08 · 02:00'),
    ).toBeInTheDocument();
    expect(
      within(card).getByText(
        m.cycle_review_time_block_count_other({ count: 2 }),
      ),
    ).toBeInTheDocument();
    expect(
      within(card).getByText(m.event_status_scheduled()),
    ).toBeInTheDocument();
    expect(within(card).queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('PlanningEventCard move preview', () => {
  it.each([
    [true, 1],
    [false, 0],
  ])('with canPreviewMove=%s offers %s move preview in the ⋯ menu', async (canPreviewMove, count) => {
    renderWithProviders(
      <TimezoneProvider churchTimezone="UTC">
        <PlanningEventCard
          row={rowWithTwoEventTimeBlocks()}
          isReadOnly
          canView={false}
          cycleStart="2026-08-01"
          canPreviewMove={canPreviewMove}
          {...baseProps()}
        />
      </TimezoneProvider>,
    );

    expect(
      textsOf(await rowMenuItems('Sunday Service')).filter(
        (text) => text === m.event_move_preview_action(),
      ),
    ).toHaveLength(count);
  });
});

describe('PlanningEventCard edit', () => {
  it.each([
    [true, 1],
    [false, 0],
  ])('with canEdit=%s offers %s edit in the ⋯ menu', async (canEdit, count) => {
    renderWithProviders(
      <TimezoneProvider churchTimezone="UTC">
        <PlanningEventCard
          row={rowWithTwoEventTimeBlocks()}
          isReadOnly
          canView={false}
          cycleStart="2026-08-01"
          canEdit={canEdit}
          {...baseProps()}
        />
      </TimezoneProvider>,
    );

    expect(
      textsOf(await rowMenuItems('Sunday Service')).filter(
        (text) => text === m.event_edit_preview_action(),
      ),
    ).toHaveLength(count);
  });
});

describe('PlanningEventCard cancellation', () => {
  it('offers Cancel event after the move preview for a cancellable Event', async () => {
    renderWithProviders(
      <TimezoneProvider churchTimezone="UTC">
        <PlanningEventCard
          row={rowWithTwoEventTimeBlocks()}
          isReadOnly
          canView={false}
          cycleStart="2026-08-01"
          canPreviewMove
          canCancel
          {...baseProps()}
        />
      </TimezoneProvider>,
    );

    expect(textsOf(await rowMenuItems('Sunday Service'))).toEqual([
      m.event_move_preview_action(),
      m.event_cancel_action(),
    ]);
  });

  it('ends the card head with the eye, then the ⋯ menu with Cancelar last and destructive', async () => {
    renderWithProviders(
      <TimezoneProvider churchTimezone="UTC">
        <PlanningEventCard
          row={rowWithTwoEventTimeBlocks()}
          isReadOnly={false}
          canView
          cycleStart="2026-08-01"
          canPreviewMove
          canCancel
          {...baseProps()}
        />
      </TimezoneProvider>,
    );

    const view = screen.getByRole('link', { name: 'Ver Sunday Service' });
    const menu = screen.getByRole('button', {
      name: m.row_actions_menu_label({ name: 'Sunday Service' }),
    });
    expect(view.nextElementSibling).toBe(menu);
    const items = await rowMenuItems('Sunday Service');
    expect(items.at(-1)).toHaveTextContent(m.event_cancel_action());
    expect(items.at(-1)).toHaveAttribute('data-variant', 'destructive');
  });

  it('keeps a cancelled Event visible, greyed and struck through, offering only Hide', async () => {
    renderWithProviders(
      <TimezoneProvider churchTimezone="UTC">
        <PlanningEventCard
          row={{ ...rowWithTwoEventTimeBlocks(), status: 'cancelled' }}
          isReadOnly
          canView={false}
          cycleStart="2026-08-01"
          {...baseProps()}
        />
      </TimezoneProvider>,
    );

    const card = screen.getByTestId('planning-event-card');
    expect(card).toHaveClass('opacity-60');
    expect(within(card).getByText('Sunday Service')).toHaveClass(
      'line-through',
    );
    expect(
      within(card).getByText(m.event_status_cancelled()),
    ).toBeInTheDocument();
    expect(
      within(card).queryAllByRole('button', { name: /Cancelar|Mover/ }),
    ).toHaveLength(0);
    expect(textsOf(await rowMenuItems('Sunday Service'))).toEqual([
      m.event_hide_action(),
    ]);
  });
});

describe('PlanningEventCard block cancellation', () => {
  afterEach(() => resetClock());

  it('offers Cancel only on a future active block, strikes through a cancelled one and keeps siblings unchanged', async () => {
    setTestClock({ instant: parseInstant({ value: '2026-08-02T09:30:00Z' }) });
    const row = rowWithTwoEventTimeBlocks();
    const [started, future] = row.eventTimeBlocks;
    if (!started || !future) throw new Error('fixture needs two blocks');
    row.eventTimeBlocks = [
      started,
      future,
      {
        ...future,
        eventTimeBlockId: 'event-time-block-3',
        label: 'Closing',
        status: 'cancelled',
      },
    ];

    renderWithProviders(
      <TimezoneProvider churchTimezone="UTC">
        <PlanningEventCard
          row={row}
          isReadOnly
          canView={false}
          cycleStart="2026-08-01"
          canCancelBlocks
          {...baseProps()}
        />
      </TimezoneProvider>,
    );

    const offersCancel = async (label: string) =>
      textsOf(await rowMenuItems(`Sunday Service · ${label}`)).includes(
        m.event_cancel_block_action(),
      );
    expect(await offersCancel('Worship')).toBe(false);
    expect(await offersCancel('Message')).toBe(true);
    expect(await offersCancel('Closing')).toBe(false);
    expect(screen.getByText('Closing').parentElement).toHaveClass(
      'line-through',
    );
    expect(screen.getByText('Message').parentElement).not.toHaveClass(
      'line-through',
    );
  });

  it('offers no move preview on a cancelled block, which cannot move', async () => {
    const row = rowWithTwoEventTimeBlocks();
    const [worship, message] = row.eventTimeBlocks;
    if (!worship || !message) throw new Error('fixture needs two blocks');
    row.eventTimeBlocks = [worship, { ...message, status: 'cancelled' }];

    renderWithProviders(
      <TimezoneProvider churchTimezone="UTC">
        <PlanningEventCard
          row={row}
          isReadOnly
          canView={false}
          cycleStart="2026-08-01"
          canPreviewMove
          {...baseProps()}
        />
      </TimezoneProvider>,
    );

    const offersMove = async (title: string) =>
      textsOf(await rowMenuItems(title)).includes(
        m.event_move_preview_action(),
      );
    expect(await offersMove('Sunday Service · Worship')).toBe(true);
    expect(await offersMove('Sunday Service · Message')).toBe(false);
  });
});

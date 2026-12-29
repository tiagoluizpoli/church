import { m } from '@church/i18n/messages';
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { type ReactNode, useLayoutEffect } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { SelectCycleButtons } from './select-cycle-buttons';
import { CycleReviewCard } from '@/features/core/calendar/components/planning-admin/cycle-review-card';
import {
  PlanningAdminProvider,
  useCycleSelection,
} from '@/features/core/calendar/components/planning-admin/planning-admin-context';
import { renderWithProviders } from '@/tests/setup/render';
import { atViewportWidth } from '@/tests/setup/viewport';

const listCycles = vi.fn();
const listEventTemplates = vi.fn().mockResolvedValue({ templates: [] });
const getCycle = vi.fn();
const deletePlanningEventTimeBlock = vi.fn().mockResolvedValue(undefined);
const setPlanningEventHidden = vi.fn().mockResolvedValue(undefined);
const setPlanningEventTimeBlockHidden = vi.fn().mockResolvedValue(undefined);

vi.mock('@/utils/api-instances', () => ({
  adminApi: {
    listCycles: (...args: unknown[]) => listCycles(...args),
    listEventTemplates: (...args: unknown[]) => listEventTemplates(...args),
    getCycle: (...args: unknown[]) => getCycle(...args),
    deletePlanningEventTimeBlock: (...args: unknown[]) =>
      deletePlanningEventTimeBlock(...args),
    setPlanningEventHidden: (...args: unknown[]) =>
      setPlanningEventHidden(...args),
    setPlanningEventTimeBlockHidden: (...args: unknown[]) =>
      setPlanningEventTimeBlockHidden(...args),
  },
}));

interface MockLinkProps {
  children: ReactNode;
  params?: Record<string, string>;
  className?: string;
  'aria-label'?: string;
}

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    children,
    params,
    className,
    'aria-label': label,
  }: MockLinkProps) => (
    <a
      aria-label={label}
      className={className}
      href={`/app/cycles/${params?.cycleId}/events/${params?.eventId}`}
    >
      {children}
    </a>
  ),
}));

interface RenderCycleReviewCardInput {
  isReadOnly?: boolean;
  churchTimezone?: string;
  revealEventId?: string;
}

function render({
  isReadOnly = false,
  churchTimezone,
  revealEventId,
}: RenderCycleReviewCardInput = {}) {
  return renderWithProviders(
    <PlanningAdminProvider>
      <SelectCycleButtons />
      <CycleReviewCard isReadOnly={isReadOnly} revealEventId={revealEventId} />
    </PlanningAdminProvider>,
    { churchTimezone },
  );
}

async function selectTheOnlyCycle() {
  const user = userEvent.setup();
  await user.click(
    (await screen.findAllByRole('button', { name: /^Selecionar / }))[0],
  );
  return user;
}

/** `dom., 02/08 · 09:00 – 11:00`, a second day after the dash when the range
 * crosses one; a time block on its Event's day is its hours alone. */
function isTimeRangeText(content: string): boolean {
  const day = '[a-záçã]{3}\\.?, \\d{2}/\\d{2} · ';
  const time = '\\d{2}:\\d{2}';
  return new RegExp(`^(${day})?${time} – (${day})?${time}$`, 'i').test(content);
}

interface TwoEventCycleResponseInput {
  state: 'draft' | 'open';
}

function twoEventCycleResponse({ state }: TwoEventCycleResponseInput) {
  return {
    cycle: {
      id: 'cycle-1',
      name: 'August 2026',
      startDate: '2026-08-01',
      endDate: '2026-08-31',
      state,
    },
    events: [
      {
        event: {
          id: 'event-1',
          title: 'Sunday Service',
          start: '2026-08-02T09:00:00Z',
          end: '2026-08-02T11:00:00Z',
          status: 'scheduled',
        },
        eventTimeBlocks: [
          {
            id: 'event-time-block-1',
            label: 'Worship',
            startTime: '2026-08-02T09:00:00Z',
            endTime: '2026-08-02T10:00:00Z',
            status: 'active',
          },
          {
            id: 'event-time-block-2',
            label: 'Message',
            startTime: '2026-08-02T10:00:00Z',
            endTime: '2026-08-02T11:00:00Z',
            status: 'active',
          },
        ],
      },
      {
        event: {
          id: 'event-2',
          title: 'Wednesday Service',
          start: '2026-08-05T19:00:00Z',
          end: '2026-08-05T20:00:00Z',
          status: 'scheduled',
        },
        eventTimeBlocks: [
          {
            id: 'event-time-block-3',
            label: null,
            startTime: '2026-08-05T19:00:00Z',
            endTime: '2026-08-05T20:00:00Z',
            status: 'active',
          },
        ],
      },
    ],
  };
}

interface RenderCancelledInput {
  hiddenBlock?: boolean;
  hiddenEvent?: boolean;
}

/** The items of the ⋯ menu naming `record` inside `scope`, as their text; none when it has no menu. */
async function rowMenuItems(scope: HTMLElement, record: string) {
  const trigger = within(scope).queryByRole('button', {
    name: m.row_actions_menu_label({ name: record }),
  });
  if (!trigger) return [];
  const user = userEvent.setup();
  await user.click(trigger);
  const items = (await screen.findAllByRole('menuitem')).map(
    (item) => item.cloneNode(true) as HTMLElement,
  );
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  return items;
}

/** Opens the ⋯ menu naming `record` inside `scope` and picks `action`. */
async function chooseIn(scope: HTMLElement, record: string, action: string) {
  const user = userEvent.setup();
  await user.click(
    within(scope).getByRole('button', {
      name: m.row_actions_menu_label({ name: record }),
    }),
  );
  await user.click(await screen.findByRole('menuitem', { name: action }));
}

describe('CycleReviewCard header consolidation (US1)', () => {
  it('does not duplicate the cycle summary or the outer card title in the review body', async () => {
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-08-01',
          endDate: '2026-08-31',
          state: 'draft',
        },
      ],
    });
    getCycle.mockResolvedValue(twoEventCycleResponse({ state: 'draft' }));

    render();
    await selectTheOnlyCycle();

    const table = await screen.findByRole('grid', {
      name: m.cycle_review_title(),
    });
    const reviewBody = table.closest(
      '[data-slot="card-content"]',
    ) as HTMLElement;

    expect(
      screen.queryByTestId('selected-cycle-summary'),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Selected cycle review')).not.toBeInTheDocument();
    expect(
      within(reviewBody).queryByText('August 2026'),
    ).not.toBeInTheDocument();
    expect(
      within(reviewBody).queryByText('2026-08-01'),
    ).not.toBeInTheDocument();
    expect(
      within(reviewBody).getByText(m.cycle_review_title()),
    ).toBeInTheDocument();
  });
});

describe('CycleReviewCard timezone-aware date/time split (US2)', () => {
  it('renders a day row with its full span and an expanded time block row as a dated instant range, with no raw ISO or arrow', async () => {
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-08-01',
          endDate: '2026-08-31',
          state: 'draft',
        },
      ],
    });
    getCycle.mockResolvedValue(twoEventCycleResponse({ state: 'draft' }));

    render({ churchTimezone: 'UTC' });
    await selectTheOnlyCycle();

    const table = await screen.findByRole('grid', {
      name: m.cycle_review_title(),
    });

    expect(within(table).getAllByText(isTimeRangeText).length).toBe(2);
    expect(within(table).queryByText(/Z/)).not.toBeInTheDocument();
    expect(within(table).queryByText(/→/)).not.toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(
      within(table).getByRole('button', { name: 'Expandir Sunday Service' }),
    );

    const eventTimeBlockTimeCells = within(table).getAllByText(isTimeRangeText);
    expect(eventTimeBlockTimeCells.length).toBeGreaterThan(0);
    for (const cell of eventTimeBlockTimeCells) {
      expect(cell.textContent).not.toMatch(/Z/);
    }
  });

  it('below lg leaves out the date and horários columns and puts the date under the name', async () => {
    atViewportWidth(768);
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-08-01',
          endDate: '2026-08-31',
          state: 'draft',
        },
      ],
    });
    getCycle.mockResolvedValue(twoEventCycleResponse({ state: 'draft' }));

    render({ churchTimezone: 'UTC' });
    const user = await selectTheOnlyCycle();

    const table = await screen.findByRole('grid', {
      name: m.cycle_review_title(),
    });
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((header) => header.textContent);
    expect(headers).toEqual([
      m.cycle_review_column_event(),
      m.cycle_review_column_status(),
      m.cycle_review_column_actions(),
    ]);
    expect(within(table).getAllByText(isTimeRangeText)).toHaveLength(2);

    await user.click(
      within(table).getByRole('button', { name: 'Expandir Sunday Service' }),
    );

    expect(within(table).getAllByText(isTimeRangeText).length).toBeGreaterThan(
      2,
    );
  });

  it('changes every displayed date/time with the Church Timezone', async () => {
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-08-01',
          endDate: '2026-08-31',
          state: 'draft',
        },
      ],
    });
    getCycle.mockResolvedValue(twoEventCycleResponse({ state: 'draft' }));

    render({ churchTimezone: 'UTC' });
    await selectTheOnlyCycle();
    let table = await screen.findByRole('grid', {
      name: m.cycle_review_title(),
    });
    let user = userEvent.setup();
    await user.click(
      within(table).getByRole('button', { name: 'Expandir Sunday Service' }),
    );
    const utcTimeRange =
      within(table).getAllByText(isTimeRangeText)[0].textContent;

    cleanup();

    render({ churchTimezone: 'Pacific/Kiritimati' });
    await selectTheOnlyCycle();
    table = await screen.findByRole('grid', { name: m.cycle_review_title() });
    user = userEvent.setup();
    await user.click(
      within(table).getByRole('button', { name: 'Expandir Sunday Service' }),
    );
    const kiritimatiTimeRange =
      within(table).getAllByText(isTimeRangeText)[0].textContent;

    expect(kiritimatiTimeRange).not.toBe(utcTimeRange);
  });
});

describe('CycleReviewCard table view (US2)', () => {
  it('renders each weekday entry as a collapsed row and expands to reveal its time blocks', async () => {
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-08-01',
          endDate: '2026-08-31',
          state: 'draft',
        },
      ],
    });
    getCycle.mockResolvedValue(twoEventCycleResponse({ state: 'draft' }));

    render();
    await selectTheOnlyCycle();

    const table = await screen.findByRole('grid', {
      name: m.cycle_review_title(),
    });
    expect(within(table).queryByText('Worship')).not.toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(
      within(table).getByRole('button', { name: 'Expandir Sunday Service' }),
    );

    expect(within(table).getByText('Worship')).toBeInTheDocument();
    expect(within(table).getByText('Message')).toBeInTheDocument();
    expect(within(table).queryByText('Midweek')).not.toBeInTheDocument();

    await user.click(
      within(table).getByRole('button', { name: 'Expandir Wednesday Service' }),
    );
    expect(
      within(table).getByText(m.cycle_review_time_block_fallback()),
    ).toBeInTheDocument();
    expect(within(table).getByText('Worship')).toBeInTheDocument();

    await user.click(
      within(table).getByRole('button', { name: 'Recolher Sunday Service' }),
    );
    expect(within(table).queryByText('Worship')).not.toBeInTheDocument();
    expect(
      within(table).getByText(m.cycle_review_time_block_fallback()),
    ).toBeInTheDocument();
  });

  it('localizes the Draft open controls', async () => {
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-08-01',
          endDate: '2026-08-31',
          state: 'draft',
        },
      ],
    });
    getCycle.mockResolvedValue(twoEventCycleResponse({ state: 'draft' }));

    render({});
    await selectTheOnlyCycle();

    expect(await screen.findByTestId('open-cycle-button')).toHaveTextContent(
      'Abrir ciclo',
    );
    expect(
      screen.getByText(/Confirme as datas, os horários e os tipos de evento/),
    ).toBeVisible();
  });

  it('keeps the open cycle table read-only with no new editing affordance', async () => {
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-08-01',
          endDate: '2026-08-31',
          state: 'open',
        },
      ],
    });
    getCycle.mockResolvedValue(twoEventCycleResponse({ state: 'open' }));

    render({ isReadOnly: true });
    await selectTheOnlyCycle();

    const table = await screen.findByRole('grid', {
      name: m.cycle_review_title(),
    });
    expect(table).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: m.cycles_add_event_button() }),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId('open-cycle-button')).not.toBeInTheDocument();
  });

  it('shows the empty-state message instead of an empty table when the cycle has no events', async () => {
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-08-01',
          endDate: '2026-08-31',
          state: 'draft',
        },
      ],
    });
    getCycle.mockResolvedValue({
      cycle: {
        id: 'cycle-1',
        name: 'August 2026',
        startDate: '2026-08-01',
        endDate: '2026-08-31',
        state: 'draft',
      },
      events: [],
    });

    render();
    await selectTheOnlyCycle();

    expect(await screen.findByText(m.cycle_review_empty())).toBeInTheDocument();
    expect(
      screen.queryByRole('grid', { name: m.cycle_review_title() }),
    ).not.toBeInTheDocument();
  });
});

describe('CycleReviewCard day/time block edit and delete (US3)', () => {
  it("draft cycle opens the nested Event page from the eye and keeps only time block delete controls, disabling delete for a day's only time block", async () => {
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-08-01',
          endDate: '2026-08-31',
          state: 'draft',
        },
      ],
    });
    getCycle.mockResolvedValue(twoEventCycleResponse({ state: 'draft' }));

    render();
    await selectTheOnlyCycle();
    const table = await screen.findByRole('grid', {
      name: m.cycle_review_title(),
    });

    expect(
      within(table).queryByRole('button', { name: /^Excluir dia/ }),
    ).not.toBeInTheDocument();
    expect(
      within(table).getByRole('link', { name: 'Ver Sunday Service' }),
    ).toHaveAttribute('href', '/app/cycles/cycle-1/events/event-1');

    const user = userEvent.setup();
    await user.click(
      within(table).getByRole('button', { name: 'Expandir Sunday Service' }),
    );
    const [remove] = await rowMenuItems(table, 'Worship');
    expect(remove).toHaveTextContent('Excluir horário');
    expect(remove).not.toHaveAttribute('aria-disabled', 'true');
    expect(
      within(table).queryByRole('button', { name: 'Editar horário Worship' }),
    ).not.toBeInTheDocument();

    await user.click(
      within(table).getByRole('button', { name: 'Expandir Wednesday Service' }),
    );
    const [onlyBlock] = await rowMenuItems(
      table,
      m.cycle_review_time_block_fallback(),
    );
    expect(onlyBlock).toHaveTextContent('Excluir horário');
    expect(onlyBlock).toHaveAttribute('aria-disabled', 'true');
  });

  it('deleting a non-last time block, after confirming, calls the delete-event-time-block handler', async () => {
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-08-01',
          endDate: '2026-08-31',
          state: 'draft',
        },
      ],
    });
    getCycle.mockResolvedValue(twoEventCycleResponse({ state: 'draft' }));

    render();
    await selectTheOnlyCycle();
    const table = await screen.findByRole('grid', {
      name: m.cycle_review_title(),
    });

    const user = userEvent.setup();
    await user.click(
      within(table).getByRole('button', { name: 'Expandir Sunday Service' }),
    );
    await chooseIn(table, 'Worship', 'Excluir horário');
    await user.click(
      await screen.findByRole('button', { name: 'Excluir horário' }),
    );

    await waitFor(() =>
      expect(deletePlanningEventTimeBlock).toHaveBeenCalledWith(
        'cycle-1',
        'event-1',
        'event-time-block-1',
      ),
    );
  });

  it('keeps the desktop delete-event-time-block confirm dialog open with a "Deleting…" label until the mutation settles', async () => {
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-08-01',
          endDate: '2026-08-31',
          state: 'draft',
        },
      ],
    });
    getCycle.mockResolvedValue(twoEventCycleResponse({ state: 'draft' }));
    let resolveDelete: () => void = () => undefined;
    deletePlanningEventTimeBlock.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveDelete = resolve;
        }),
    );

    render();
    await selectTheOnlyCycle();
    const table = await screen.findByRole('grid', {
      name: m.cycle_review_title(),
    });

    const user = userEvent.setup();
    await user.click(
      within(table).getByRole('button', { name: 'Expandir Sunday Service' }),
    );
    await chooseIn(table, 'Worship', 'Excluir horário');
    await user.click(
      await screen.findByRole('button', { name: 'Excluir horário' }),
    );

    const dialog = await screen.findByRole('alertdialog');
    expect(
      await within(dialog).findByRole('button', { name: 'Excluindo…' }),
    ).toBeDisabled();
    expect(
      within(dialog).getByRole('button', { name: 'Cancelar' }),
    ).toBeDisabled();

    resolveDelete();
    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument(),
    );
  });

  it('puts the Delete time block action in the ⋯ menu, styled destructive', async () => {
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-08-01',
          endDate: '2026-08-31',
          state: 'draft',
        },
      ],
    });
    getCycle.mockResolvedValue(twoEventCycleResponse({ state: 'draft' }));

    render();
    await selectTheOnlyCycle();
    const table = await screen.findByRole('grid', {
      name: m.cycle_review_title(),
    });

    const user = userEvent.setup();
    await user.click(
      within(table).getByRole('button', { name: 'Expandir Sunday Service' }),
    );
    const [remove] = await rowMenuItems(table, 'Worship');
    expect(remove).toHaveAttribute('data-variant', 'destructive');
  });

  it('open cycle shows no edit/delete controls anywhere in the table', async () => {
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-08-01',
          endDate: '2026-08-31',
          state: 'open',
        },
      ],
    });
    getCycle.mockResolvedValue(twoEventCycleResponse({ state: 'open' }));

    render({ isReadOnly: true });
    await selectTheOnlyCycle();
    const table = await screen.findByRole('grid', {
      name: m.cycle_review_title(),
    });

    const user = userEvent.setup();
    await user.click(
      within(table).getByRole('button', { name: 'Expandir Sunday Service' }),
    );

    expect(
      within(table).queryByRole('button', { name: /^Excluir dia/ }),
    ).not.toBeInTheDocument();
    expect(
      within(table).queryByRole('link', { name: /^Editar dia/ }),
    ).not.toBeInTheDocument();
    expect(
      within(table).queryByRole('button', { name: /^Delete eventTimeBlock/ }),
    ).not.toBeInTheDocument();
    expect(
      within(table).queryByRole('button', { name: /^Edit eventTimeBlock/ }),
    ).not.toBeInTheDocument();
  });
});

describe('CycleReviewCard reveal of a saved Event', () => {
  it('expands and marks the Event named by the route, leaving others collapsed', async () => {
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-08-01',
          endDate: '2026-08-31',
          state: 'draft',
        },
      ],
    });
    getCycle.mockResolvedValue(twoEventCycleResponse({ state: 'draft' }));

    render({ revealEventId: 'event-1' });
    await selectTheOnlyCycle();
    const table = await screen.findByRole('grid', {
      name: m.cycle_review_title(),
    });

    expect(await within(table).findByText('Worship')).toBeInTheDocument();
    const revealed = within(table).getByTestId('revealed-event-row');
    expect(revealed).toHaveTextContent('Sunday Service');
    expect(within(table).queryAllByTestId('revealed-event-row')).toHaveLength(
      1,
    );
  });

  it('offers no add-Event trigger inside the review list', async () => {
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-08-01',
          endDate: '2026-08-31',
          state: 'draft',
        },
      ],
    });
    getCycle.mockResolvedValue(twoEventCycleResponse({ state: 'draft' }));

    render();
    await selectTheOnlyCycle();
    const mobileList = await screen.findByTestId('planning-events-list');

    expect(
      within(mobileList).queryByRole('button', {
        name: m.cycles_add_event_button(),
      }),
    ).not.toBeInTheDocument();
  });
});

describe('CycleReviewCard desktop bulk expand/collapse (US5)', () => {
  it('"Expand all" reveals every day row\'s time blocks; "Collapse all" hides them all', async () => {
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-08-01',
          endDate: '2026-08-31',
          state: 'draft',
        },
      ],
    });
    getCycle.mockResolvedValue(twoEventCycleResponse({ state: 'draft' }));

    render();
    await selectTheOnlyCycle();
    const table = await screen.findByRole('grid', {
      name: m.cycle_review_title(),
    });
    expect(within(table).queryByText('Worship')).not.toBeInTheDocument();
    expect(
      within(table).queryByText(m.cycle_review_time_block_fallback()),
    ).not.toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(
      screen.getByRole('button', { name: m.cycle_review_expand_all() }),
    );
    expect(within(table).getByText('Worship')).toBeInTheDocument();
    expect(within(table).getByText('Message')).toBeInTheDocument();
    expect(
      within(table).getByText(m.cycle_review_time_block_fallback()),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: m.cycle_review_collapse_all() }),
    );
    expect(within(table).queryByText('Worship')).not.toBeInTheDocument();
    expect(
      within(table).queryByText(m.cycle_review_time_block_fallback()),
    ).not.toBeInTheDocument();
  });

  it('keeps the two buttons on the title row', async () => {
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-08-01',
          endDate: '2026-08-31',
          state: 'open',
        },
      ],
    });
    getCycle.mockResolvedValue(twoEventCycleResponse({ state: 'open' }));

    render();
    await selectTheOnlyCycle();

    const titleRow = await screen.findByTestId('cycle-review-title-row');
    expect(titleRow).toHaveTextContent(m.cycle_review_title());
    for (const name of [
      m.cycle_review_expand_all(),
      m.cycle_review_collapse_all(),
    ])
      expect(within(titleRow).getByRole('button', { name })).toBeVisible();
  });

  it.each([
    ['open', 'scheduled', true],
    ['open', 'cancelled', false],
    ['past', 'scheduled', false],
  ])('in a %s Cycle offers the eye on a %s Event: %s', async (state, status, offered) => {
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-08-01',
          endDate: '2026-08-31',
          state,
        },
      ],
    });
    const response = twoEventCycleResponse({ state: state as 'open' });
    for (const { event } of response.events) event.status = status;
    getCycle.mockResolvedValue(response);

    render({ isReadOnly: true });
    await selectTheOnlyCycle();
    const table = await screen.findByRole('grid', {
      name: m.cycle_review_title(),
    });

    expect(
      within(table).queryAllByRole('link', { name: /^Ver / }),
    ).toHaveLength(offered ? 2 : 0);
    const list = screen.getByTestId('planning-events-list');
    expect(within(list).queryAllByRole('link', { name: /^Ver / })).toHaveLength(
      offered ? 2 : 0,
    );
  });

  it('does not leak expanded time block rows into the mobile card list', async () => {
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-08-01',
          endDate: '2026-08-31',
          state: 'draft',
        },
      ],
    });
    getCycle.mockResolvedValue(twoEventCycleResponse({ state: 'draft' }));

    render();
    await selectTheOnlyCycle();
    const mobileList = await screen.findByTestId('planning-events-list');
    expect(
      within(mobileList).getAllByTestId('planning-event-card'),
    ).toHaveLength(2);

    const user = userEvent.setup();
    await user.click(
      screen.getByRole('button', { name: m.cycle_review_expand_all() }),
    );

    // Expanding on desktop must not add time block rows to the mobile list, which
    // has no card representation for them (`renderMobileCard` renders
    // nothing for a time block row) and would otherwise leak empty placeholder
    // elements into the mobile listbox.
    expect(
      within(mobileList).getAllByTestId('planning-event-card'),
    ).toHaveLength(2);
    expect(mobileList.children).toHaveLength(3); // week heading + 2 cards
  });

  it('is one-shot, not a synced toggle: re-collapsing one row after "Expand all" still lets "Collapse all" collapse everything', async () => {
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-08-01',
          endDate: '2026-08-31',
          state: 'draft',
        },
      ],
    });
    getCycle.mockResolvedValue(twoEventCycleResponse({ state: 'draft' }));

    render();
    await selectTheOnlyCycle();
    const table = await screen.findByRole('grid', {
      name: m.cycle_review_title(),
    });

    const user = userEvent.setup();
    await user.click(
      screen.getByRole('button', { name: m.cycle_review_expand_all() }),
    );
    await user.click(
      within(table).getByRole('button', { name: 'Recolher Sunday Service' }),
    );
    expect(within(table).queryByText('Worship')).not.toBeInTheDocument();
    expect(
      within(table).getByText(m.cycle_review_time_block_fallback()),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: m.cycle_review_collapse_all() }),
    );
    expect(within(table).queryByText('Worship')).not.toBeInTheDocument();
    expect(
      within(table).queryByText(m.cycle_review_time_block_fallback()),
    ).not.toBeInTheDocument();
  });
});

describe('CycleReviewCard weekly review', () => {
  function reviewEvent({
    id,
    title,
    start,
    end,
    location,
  }: {
    id: string;
    title: string;
    start: string;
    end: string;
    location?: string;
  }) {
    return {
      event: { id, title, start, end, location, status: 'scheduled' },
      eventTimeBlocks: [
        {
          id: `${id}-block`,
          label: `${title} block`,
          startTime: start,
          endTime: end,
          status: 'active',
        },
      ],
    };
  }

  async function renderWeeks(events: ReturnType<typeof reviewEvent>[]) {
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'October 2026',
          startDate: '2026-10-11',
          endDate: '2026-10-24',
          state: 'draft',
        },
      ],
    });
    getCycle.mockResolvedValue({
      cycle: {
        id: 'cycle-1',
        name: 'October 2026',
        startDate: '2026-10-11',
        endDate: '2026-10-24',
        state: 'draft',
      },
      events,
    });
    // Church is UTC-3: 23:00 Saturday 17th there is already Sunday 18th in UTC.
    render({ churchTimezone: 'America/Sao_Paulo' });
    await selectTheOnlyCycle();
    return screen.findByRole('grid', { name: m.cycle_review_title() });
  }

  it('groups Events into Church-local weeks in the order they arrive, using the Church day rather than the UTC day', async () => {
    const table = await renderWeeks([
      reviewEvent({
        id: 'e1',
        title: 'First Sunday',
        start: '2026-10-11T13:00:00Z',
        end: '2026-10-11T15:00:00Z',
      }),
      reviewEvent({
        id: 'e2',
        title: 'Saturday night',
        start: '2026-10-18T02:00:00Z',
        end: '2026-10-18T04:00:00Z',
      }),
      reviewEvent({
        id: 'e3',
        title: 'Next Sunday',
        start: '2026-10-18T13:00:00Z',
        end: '2026-10-18T15:00:00Z',
      }),
    ]);

    const labels = within(table)
      .getAllByRole('rowheader')
      .map((cell) => cell.textContent);

    expect(labels).toEqual([
      m.cycle_review_week({ start: '11/10/2026', end: '17/10/2026' }),
      expect.stringContaining('First Sunday'),
      expect.stringContaining('Saturday night'),
      m.cycle_review_week({ start: '18/10/2026', end: '24/10/2026' }),
      expect.stringContaining('Next Sunday'),
    ]);
  });

  it('shows a multi-day Event once with its location, full span and counts consistent with the header', async () => {
    const table = await renderWeeks([
      reviewEvent({
        id: 'retreat',
        title: 'Retreat',
        location: 'Mountain camp',
        start: '2026-10-16T22:00:00Z',
        end: '2026-10-19T14:00:00Z',
      }),
    ]);

    expect(within(table).getAllByText(/Retreat/)).toHaveLength(1);
    expect(
      within(table).getByText(
        m.cycle_review_location({ location: 'Mountain camp' }),
      ),
    ).toBeInTheDocument();
    expect(
      within(table).getByText('sex., 16/10 · 19:00 – seg., 19/10 · 11:00'),
    ).toBeInTheDocument();
  });
});

describe('CycleReviewCard resolution states', () => {
  it('shows a loading state, never another Cycle, while the route Cycle resolves', async () => {
    getCycle.mockReturnValue(new Promise(() => undefined));
    listCycles.mockResolvedValue({ cycles: [] });
    renderWithProviders(
      <PlanningAdminProvider>
        <SelectCycle cycleId="cycle-2" />
        <CycleReviewCard cycleId="cycle-2" isReadOnly={false} />
      </PlanningAdminProvider>,
    );

    const loading = await screen.findByRole('status', {
      name: m.cycle_review_loading(),
    });
    expect(loading).toHaveAttribute('aria-busy', 'true');
    await waitFor(() =>
      expect(loading.querySelector('[data-slot="skeleton"]')).not.toBeNull(),
    );
    expect(screen.queryByTestId('open-cycle-button')).not.toBeInTheDocument();
  });

  it('keeps the reviewed Cycle on screen while a refetch is in flight', async () => {
    getCycle.mockResolvedValue(twoEventCycleResponse({ state: 'draft' }));
    listCycles.mockResolvedValue({ cycles: [] });
    const queryClient = new QueryClient();
    renderWithProviders(
      <PlanningAdminProvider>
        <SelectCycle cycleId="cycle-1" />
        <CycleReviewCard cycleId="cycle-1" isReadOnly={false} />
      </PlanningAdminProvider>,
      { queryClient },
    );
    expect(
      await screen.findByRole('grid', { name: m.cycle_review_title() }),
    ).toBeInTheDocument();
    getCycle.mockClear();
    getCycle.mockReturnValue(new Promise(() => undefined));
    act(() => {
      void queryClient.invalidateQueries();
    });
    await waitFor(() => expect(getCycle).toHaveBeenCalled());
    expect(
      screen.getByRole('grid', { name: m.cycle_review_title() }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('status', { name: m.cycle_review_loading() }),
    ).not.toBeInTheDocument();
  });

  it('keeps a retryable failure distinct from an empty Cycle', async () => {
    getCycle.mockRejectedValueOnce(new Error('network'));
    getCycle.mockResolvedValue(twoEventCycleResponse({ state: 'draft' }));
    listCycles.mockResolvedValue({ cycles: [] });
    renderWithProviders(
      <PlanningAdminProvider>
        <SelectCycle cycleId="cycle-1" />
        <CycleReviewCard cycleId="cycle-1" isReadOnly={false} />
      </PlanningAdminProvider>,
    );

    const alert = await screen.findByTestId('cycle-review-error');
    expect(alert).toHaveTextContent(m.cycle_review_error());
    expect(screen.queryByTestId('cycle-review-empty')).not.toBeInTheDocument();

    await userEvent.click(
      within(alert).getByRole('button', { name: m.event_templates_retry() }),
    );

    expect(
      await screen.findByRole('grid', { name: m.cycle_review_title() }),
    ).toBeInTheDocument();
  });

  it('shows the scoped not-found message for a missing Cycle', async () => {
    getCycle.mockRejectedValue(
      Object.assign(new AxiosError('missing'), { response: { status: 404 } }),
    );
    listCycles.mockResolvedValue({ cycles: [] });
    renderWithProviders(
      <PlanningAdminProvider>
        <SelectCycle cycleId="missing" />
        <CycleReviewCard cycleId="missing" isReadOnly={false} />
      </PlanningAdminProvider>,
    );

    expect(
      await screen.findByTestId('cycle-review-not-found'),
    ).toHaveTextContent(m.cycle_review_not_found());
  });
});

interface SelectCycleProps {
  cycleId: string;
}

/** Stands in for the route, which selects its `$cycleId` on mount. */
function SelectCycle({ cycleId }: SelectCycleProps) {
  const { handleSelectCycle } = useCycleSelection();
  useLayoutEffect(() => {
    handleSelectCycle({ cycleId });
  }, [cycleId, handleSelectCycle]);
  return null;
}

describe('CycleReviewCard cancelled scopes', () => {
  it('keeps a cancelled Event listed and badges a cancelled block, also after a refetch', async () => {
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-08-01',
          endDate: '2026-08-31',
          state: 'open',
        },
      ],
    });
    const before = twoEventCycleResponse({ state: 'open' });
    getCycle.mockResolvedValue(before);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    renderWithProviders(
      <PlanningAdminProvider>
        <SelectCycleButtons />
        <CycleReviewCard isReadOnly />
      </PlanningAdminProvider>,
      { queryClient },
    );
    const user = await selectTheOnlyCycle();
    await user.click(
      await screen.findByRole('button', { name: m.cycle_review_expand_all() }),
    );
    const table = screen.getByRole('grid', { name: m.cycle_review_title() });
    expect(
      within(table).queryByText(m.event_status_cancelled()),
    ).not.toBeInTheDocument();

    const [sunday, wednesday] = before.events;
    const [worship, message] = sunday.eventTimeBlocks;
    getCycle.mockResolvedValue({
      ...before,
      events: [
        {
          ...sunday,
          eventTimeBlocks: [{ ...worship, status: 'cancelled' }, message],
        },
        {
          ...wednesday,
          event: { ...wednesday.event, status: 'cancelled' },
        },
      ],
    });
    await act(() =>
      queryClient.invalidateQueries({ queryKey: ['cycle-details'] }),
    );

    const rowOf = (text: string) =>
      within(table).getByText(text).closest('[role="row"]') as HTMLElement;
    await waitFor(() =>
      expect(rowOf('Wednesday Service')).toHaveTextContent(
        m.event_status_cancelled(),
      ),
    );
    expect(rowOf('Worship')).toHaveTextContent(m.event_status_cancelled());
    expect(rowOf('Message')).not.toHaveTextContent(m.event_status_cancelled());
    const cards = screen.getAllByTestId('planning-event-card');
    expect(cards).toHaveLength(2);
    expect(cards[1]).toHaveTextContent(m.event_status_cancelled());
    const [worshipItem, messageItem] = within(cards[0]).getAllByTestId(
      'planning-event-time-block-item',
    );
    expect(worshipItem).toHaveTextContent(m.event_status_cancelled());
    expect(messageItem).not.toHaveTextContent(m.event_status_cancelled());
  });
});

describe('CycleReviewCard block move on desktop', () => {
  it('offers the move preview on a single active block of an open Event, as on a phone', async () => {
    const opened = twoEventCycleResponse({ state: 'open' });
    listCycles.mockResolvedValue({ cycles: [opened.cycle] });
    getCycle.mockResolvedValue(opened);

    render({ isReadOnly: false });
    const user = await selectTheOnlyCycle();
    await user.click(
      await screen.findByRole('button', { name: m.cycle_review_expand_all() }),
    );

    const table = screen.getByRole('grid', { name: m.cycle_review_title() });
    const items = await rowMenuItems(table, 'Worship');
    expect(items.map((item) => item.textContent)).toContain(
      m.event_move_preview_action(),
    );
  });
});

describe('CycleReviewCard actions on cancelled scopes', () => {
  it('offers no cancel, move or delete action on a cancelled Event or block', async () => {
    const opened = twoEventCycleResponse({ state: 'open' });
    const [sunday, wednesday] = opened.events;
    const [worship, message] = sunday.eventTimeBlocks;
    listCycles.mockResolvedValue({ cycles: [opened.cycle] });
    getCycle.mockResolvedValue({
      ...opened,
      events: [
        {
          ...sunday,
          eventTimeBlocks: [{ ...worship, status: 'cancelled' }, message],
        },
        { ...wednesday, event: { ...wednesday.event, status: 'cancelled' } },
      ],
    });

    render({ isReadOnly: true });
    const user = await selectTheOnlyCycle();
    await user.click(
      await screen.findByRole('button', { name: m.cycle_review_expand_all() }),
    );

    const table = screen.getByRole('grid', { name: m.cycle_review_title() });
    const rowOf = (text: string) =>
      within(table).getByText(text).closest('[role="row"]') as HTMLElement;
    const changeNames = (title: string) => [
      m.event_cancel_action_label({ title }),
      `Excluir horário ${title}`,
    ];
    for (const title of ['Wednesday Service', 'Worship']) {
      for (const name of changeNames(title)) {
        expect(
          within(rowOf(title)).queryByRole('button', { name }),
        ).not.toBeInTheDocument();
      }
      expect(
        within(rowOf(title)).queryByRole('button', { name: /^Mover/ }),
      ).not.toBeInTheDocument();
    }
  });
});

describe('CycleReviewCard hidden cancelled scopes', () => {
  /** Sunday: scheduled, its Worship block cancelled. Wednesday: cancelled. */
  async function renderCancelled({
    hiddenBlock = false,
    hiddenEvent = false,
  }: RenderCancelledInput = {}) {
    const past = twoEventCycleResponse({ state: 'open' });
    const [sunday, wednesday] = past.events;
    const [worship, message] = sunday.eventTimeBlocks;
    const [midweek] = wednesday.eventTimeBlocks;
    listCycles.mockResolvedValue({ cycles: [past.cycle] });
    getCycle.mockResolvedValue({
      ...past,
      events: [
        {
          ...sunday,
          eventTimeBlocks: [
            { ...worship, status: 'cancelled', isHidden: hiddenBlock },
            message,
          ],
        },
        {
          event: {
            ...wednesday.event,
            status: 'cancelled',
            isHidden: hiddenEvent,
          },
          eventTimeBlocks: [
            { ...midweek, status: 'cancelled', isHidden: hiddenEvent },
          ],
        },
      ],
    });

    render({ isReadOnly: true });
    const user = await selectTheOnlyCycle();
    await user.click(
      await screen.findByRole('button', { name: m.cycle_review_expand_all() }),
    );
    const table = screen.getByRole('grid', { name: m.cycle_review_title() });
    const rowOf = (text: string) =>
      within(table).getByText(text).closest('[role="row"]') as HTMLElement;
    return { user, table, rowOf };
  }

  const midweekTitle = m.cycle_review_time_block_fallback();

  it('offers Hide on shown cancelled rows only, with no hidden marker', async () => {
    const { table, rowOf } = await renderCancelled();
    const texts = async (title: string) =>
      (await rowMenuItems(rowOf(title), title)).map((item) => item.textContent);

    expect(await texts('Wednesday Service')).toContain(
      'Ocultar evento cancelado',
    );
    expect(await texts('Worship')).toContain('Ocultar horário cancelado');
    for (const title of ['Sunday Service', 'Message']) {
      expect(
        (await texts(title)).filter((text) => text?.includes('cancelado')),
      ).toEqual([]);
    }
    expect(
      within(table).queryByText(m.event_status_hidden()),
    ).not.toBeInTheDocument();
  });

  it('marks a hidden Event and its blocks, offering Show on the Event alone', async () => {
    const { rowOf } = await renderCancelled({ hiddenEvent: true });

    expect(rowOf('Wednesday Service')).toHaveTextContent(
      m.event_status_hidden(),
    );
    expect(rowOf(midweekTitle)).toHaveTextContent(m.event_status_hidden());
    expect(await rowMenuItems(rowOf(midweekTitle), midweekTitle)).toEqual([]);
    const card = screen.getAllByTestId('planning-event-card')[1] as HTMLElement;
    expect(card).toHaveTextContent(m.event_status_hidden());
    expect(
      (await rowMenuItems(card, 'Wednesday Service')).map(
        (item) => item.textContent,
      ),
    ).toEqual(['Mostrar evento cancelado']);
  });

  it('hides a cancelled Event only after the dialog warns that sent emails stay sent', async () => {
    const { user, rowOf } = await renderCancelled();

    await chooseIn(
      rowOf('Wednesday Service'),
      'Wednesday Service',
      'Ocultar evento cancelado',
    );
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(m.event_hide_description());
    expect(setPlanningEventHidden).not.toHaveBeenCalled();
    await user.click(
      within(dialog).getByRole('button', { name: 'Ocultar evento cancelado' }),
    );

    expect(setPlanningEventHidden).toHaveBeenCalledWith('cycle-1', 'event-2', {
      hidden: true,
    });
    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument(),
    );
  });

  it('shows a hidden block again through the nested endpoint', async () => {
    const { user, rowOf } = await renderCancelled({ hiddenBlock: true });
    expect(rowOf('Worship')).toHaveTextContent(m.event_status_hidden());

    await chooseIn(rowOf('Worship'), 'Worship', 'Mostrar horário cancelado');
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Mostrar horário cancelado',
      }),
    );

    expect(setPlanningEventTimeBlockHidden).toHaveBeenCalledWith(
      'cycle-1',
      'event-1',
      'event-time-block-1',
      { hidden: false },
    );
  });
});

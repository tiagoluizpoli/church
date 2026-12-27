import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import {
  formatWeekdayShort,
  parseCalendarDay,
  parseInstant,
  setTestClock,
} from '@lunalabs/time';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BLOCK,
  BLOCK_ID,
  CYCLE_ID,
  EDITOR_PATH,
  EVENT,
  MINISTRY_ID,
  ROLES,
  SCHEDULE,
  SECTORS,
} from '@/tests/features/scheduling/components/prepare/preparation-block.fixtures';
import { activeChurchApiMock } from '@/tests/setup/active-church';
import { callerCapabilitiesFixture } from '@/tests/setup/caller-capabilities';
import { renderRoute } from '@/tests/setup/render-route';

// The fixtures are dated: pin now() before them, whatever day the suite runs.
beforeEach(() => {
  setTestClock({
    instant: parseInstant({ value: '2026-12-26T12:00:00.000Z' }),
  });
});

const api = vi.hoisted(() => ({
  listMinistries: vi.fn(),
  listScheduleSummaries: vi.fn(),
  getCycleParticipation: vi.fn(),
  getSchedule: vi.fn(),
  listSectors: vi.fn(),
  listMinistryRoles: vi.fn(),
  saveEventTimeBlockPreparation: vi.fn(),
  getAskPreview: vi.fn(),
}));
vi.mock('@/utils/api-instances', async () => ({
  adminApi: api,
  notificationsApi: {
    getNotifications: async () => ({ items: [], unreadCount: 0 }),
  },
  callerCapabilitiesApi: {
    getCallerCapabilities: async () =>
      callerCapabilitiesFixture({ ledMinistries: 1 }),
  },
  activeChurchApi: (await import('@/tests/setup/active-church'))
    .activeChurchApiMock,
}));
vi.mock('@/lib/auth-client', () => ({
  authClient: {
    getSession: vi
      .fn()
      .mockResolvedValue({ data: { user: { id: 'u1' }, session: {} } }),
    useSession: () => ({ data: null, isPending: false }),
  },
}));
vi.mock('@/components/ui/sonner', () => ({ Toaster: () => null }));

beforeEach(() => {
  vi.clearAllMocks();
  api.listMinistries.mockRejectedValue(new Error('admin-only read'));
  api.listScheduleSummaries.mockResolvedValue({ cycles: [] });
  api.getCycleParticipation.mockResolvedValue({
    dayMarkers: ['2027-01-03'],
    totals: { blocks: 1, needsAttention: 0 },
    events: [EVENT],
  });
  api.getSchedule.mockResolvedValue(SCHEDULE);
  api.listSectors.mockResolvedValue({ sectors: SECTORS });
  api.listMinistryRoles.mockResolvedValue({ roles: ROLES });
  api.getAskPreview.mockResolvedValue({
    eligibleVolunteerCount: 2,
    shiftCount: 1,
    eventCount: 1,
    flaggedBlocks: [],
    rolesWithoutHolders: [],
  });
  activeChurchApiMock.listActiveChurchOptions.mockResolvedValue({
    churches: [],
  });
});

it('loads a deep link with Home-first Schedule and Church-Timezone block breadcrumbs using only leader-callable reads', async () => {
  renderRoute({
    initialPath: EDITOR_PATH,
    churchTimezone: 'America/Sao_Paulo',
  });
  await screen.findByRole('checkbox', { name: m.usual_setup_serves_label() });
  const breadcrumbs = screen.getByTestId('breadcrumbs');
  await waitFor(() =>
    expect(
      within(breadcrumbs)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      m.nav_home(),
      m.nav_schedules(),
      'Worship · January 2027',
      m.schedule_switch_prepare(),
      '03/01/2027 22:00 – 04/01/2027 02:00',
    ]),
  );
  // The Schedule and its screen are text: the screen switch navigates.
  expect(
    [...breadcrumbs.querySelectorAll('a[href]')].map(
      (link) => link.textContent,
    ),
  ).toEqual([m.nav_home(), m.nav_schedules()]);
  expect(
    within(breadcrumbs).getByRole('link', { current: 'page' }),
  ).toHaveTextContent('03/01/2027 22:00 – 04/01/2027 02:00');
  expect(api.listMinistries).not.toHaveBeenCalled();
  expect(api.listScheduleSummaries).not.toHaveBeenCalled();
  expect(screen.getByRole('heading', { name: 'Sunday · Night' })).toBeVisible();
});

it('lets focus reach a cut breadcrumb name, so its tooltip shows the whole of it', async () => {
  // jsdom has no layout: every `data-cut` text reports two lines where one fits.
  const measured = vi
    .spyOn(Element.prototype, 'scrollHeight', 'get')
    .mockImplementation(function (this: Element) {
      return this.hasAttribute('data-cut') ? 40 : 0;
    });
  renderRoute({
    initialPath: EDITOR_PATH,
    churchTimezone: 'America/Sao_Paulo',
  });
  await screen.findByRole('checkbox', { name: m.usual_setup_serves_label() });
  const breadcrumbs = screen.getByTestId('breadcrumbs');
  await waitFor(() =>
    expect(
      within(breadcrumbs)
        .getByText('Worship · January 2027')
        .closest('[tabindex="0"]'),
    ).not.toBeNull(),
  );
  expect(
    within(breadcrumbs).getByText(m.nav_home()).closest('[tabindex="0"]'),
  ).toBeNull();
  measured.mockRestore();
});

const MORNING_ID = '66666666-6666-4666-8666-666666666666';
const MORNING = {
  ...BLOCK,
  eventTimeBlock: { ...BLOCK.eventTimeBlock, id: MORNING_ID, label: 'Morning' },
  included: false,
  shifts: [],
};
const LIST_PATH = `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`;
const CANCELLED_ID = '77777777-7777-4777-8777-777777777777';
const CANCELLED = {
  ...BLOCK,
  cancelled: true,
  eventTimeBlock: {
    ...BLOCK.eventTimeBlock,
    id: CANCELLED_ID,
    label: 'Cancelled',
    status: 'cancelled' as const,
  },
};

describe('preparing beside the retained Schedule list', () => {
  // jsdom has no scrolling; the router and the list both scroll to a row hash.
  const scroll = vi.fn();
  beforeEach(() => {
    HTMLElement.prototype.scrollIntoView = scroll;
    api.getCycleParticipation.mockResolvedValue({
      dayMarkers: ['2027-01-03'],
      totals: { blocks: 1, needsAttention: 0 },
      events: [{ ...EVENT, eventTimeBlocks: [BLOCK, MORNING] }],
    });
  });

  it('opens a block in a non-modal panel beside the filtered list and moves focus into its editor', async () => {
    const user = userEvent.setup();
    renderRoute({
      initialPath: LIST_PATH,
      churchTimezone: 'America/Sao_Paulo',
    });
    const filter = await screen.findByRole('textbox', {
      name: m.prepare_filter_name(),
    });
    await user.type(filter, 'Sunday');
    await user.click(
      screen.getByTestId(`prepare-event-time-block-row-${BLOCK_ID}`),
    );
    const heading = await screen.findByRole('heading', {
      name: 'Sunday · Night',
    });
    expect(heading).toHaveFocus();
    expect(screen.getByTestId('prepare-block-panel')).toContainElement(heading);
    // The editor names its day, and its neighbours name theirs (and say when they are not served).
    const sunday = `${formatWeekdayShort({ day: parseCalendarDay({ value: '2027-01-03' }), locale: getLocale() })} 03/01`;
    const monday = `${formatWeekdayShort({ day: parseCalendarDay({ value: '2027-01-04' }), locale: getLocale() })} 04/01`;
    expect(screen.getByTestId('preparation-block-when')).toHaveTextContent(
      `${sunday} 22:00–${monday} 02:00`,
    );
    expect(
      screen.getByRole('button', {
        name: m.prepare_next_block_named({
          target: `${sunday} 22:00 · ${m.prepare_not_served()}`,
        }),
      }),
    ).toBeEnabled();
    expect(
      screen.getByRole('button', { name: m.prepare_previous_block() }),
    ).toBeDisabled();
    expect(
      screen.getByRole('button', { name: m.usual_setup_save() }),
    ).toHaveAccessibleDescription(m.prepare_save_unchanged());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(filter).toHaveValue('Sunday');
    expect(
      screen.getByTestId(`prepare-event-time-block-row-${BLOCK_ID}`),
    ).toHaveAttribute('aria-current', 'page');
    expect(
      screen.getByTestId(`prepare-event-time-block-row-${MORNING_ID}`),
    ).not.toHaveAttribute('aria-current');
    expect(
      screen.getByRole('button', { name: m.usual_setup_save() }),
    ).toBeDisabled();
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(
        screen.queryByTestId('prepare-block-panel'),
      ).not.toBeInTheDocument(),
    );
    expect(filter).toHaveValue('Sunday');
  });

  it('steps through the filtered list on screen, not the whole Cycle', async () => {
    // The server filters: "Night" matches this block only, so it has no neighbour.
    api.getCycleParticipation.mockImplementation(
      async (_cycleId: string, params: { q?: string }) => ({
        dayMarkers: ['2027-01-03'],
        totals: { blocks: 2, needsAttention: 0 },
        events: [
          {
            ...EVENT,
            eventTimeBlocks: params.q ? [BLOCK] : [BLOCK, MORNING],
          },
        ],
      }),
    );
    renderRoute({
      initialPath: `${EDITOR_PATH}?q=Night`,
      churchTimezone: 'America/Sao_Paulo',
    });
    await screen.findByRole('heading', { name: 'Sunday · Night' });
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: m.prepare_next_block() }),
      ).toBeDisabled(),
    );
    expect(
      screen.queryByRole('button', { name: m.prepare_save_and_next() }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId(`prepare-event-time-block-row-${MORNING_ID}`),
    ).not.toBeInTheDocument();
  });

  it('steps over a cancelled block, which the list offers no eye for', async () => {
    const user = userEvent.setup();
    api.getCycleParticipation.mockResolvedValue({
      dayMarkers: ['2027-01-03'],
      totals: { blocks: 3, needsAttention: 0 },
      events: [
        {
          ...EVENT,
          eventTimeBlocks: [BLOCK, CANCELLED, MORNING],
        },
      ],
    });
    const { router } = renderRoute({
      initialPath: EDITOR_PATH,
      churchTimezone: 'America/Sao_Paulo',
    });
    await screen.findByRole('heading', { name: 'Sunday · Night' });
    await user.click(
      await screen.findByRole('button', {
        name: new RegExp(`^${m.prepare_next_block_named({ target: '' })}`),
      }),
    );
    await screen.findByRole('heading', { name: 'Sunday · Morning' });
    expect(router.state.location.pathname).toBe(
      `${LIST_PATH}/slots/${MORNING_ID}`,
    );
  });

  it.each([
    ['time block', 'block'],
    ['Event', 'event'],
  ] as const)('shows a cancelled %s opened by URL read-only, with the badge and a way back', async (_, scope) => {
    const user = userEvent.setup();
    api.getCycleParticipation.mockResolvedValue({
      dayMarkers: ['2027-01-03'],
      totals: { blocks: 2, needsAttention: 0 },
      events: [
        {
          ...EVENT,
          event: {
            ...EVENT.event,
            status: scope === 'event' ? 'cancelled' : EVENT.event.status,
          },
          eventTimeBlocks: [
            scope === 'event'
              ? {
                  ...CANCELLED,
                  eventTimeBlock: {
                    ...CANCELLED.eventTimeBlock,
                    status: 'active',
                  },
                }
              : CANCELLED,
          ],
        },
        {
          ...EVENT,
          event: { ...EVENT.event, id: 'event-2' },
          eventTimeBlocks: [BLOCK],
        },
      ],
    });
    const { router } = renderRoute({
      initialPath: `${LIST_PATH}/slots/${CANCELLED_ID}`,
      churchTimezone: 'America/Sao_Paulo',
    });
    const panel = await screen.findByTestId('prepare-block-panel');
    expect(
      await within(panel).findByText(m.prepare_block_cancelled()),
    ).toBeVisible();
    expect(within(panel).getByText(m.event_status_cancelled())).toBeVisible();
    expect(
      within(panel).getByRole('checkbox', {
        name: m.usual_setup_serves_label(),
      }),
    ).toHaveAttribute('aria-disabled', 'true');
    expect(
      within(panel).queryByRole('button', { name: m.usual_setup_save() }),
    ).not.toBeInTheDocument();
    await user.click(
      within(panel).getByRole('button', { name: m.prepare_close_block() }),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe(LIST_PATH));
    expect(api.saveEventTimeBlockPreparation).not.toHaveBeenCalled();
  });

  it('opens a block from its row’s eye, the row itself being no click target', async () => {
    const user = userEvent.setup();
    renderRoute({
      initialPath: LIST_PATH,
      churchTimezone: 'America/Sao_Paulo',
    });
    const table = await screen.findByRole('grid', {
      name: m.prepare_table_event(),
    });
    const row = within(table).getByRole('row', { name: /Sunday · Night/ });
    row.focus();
    await user.keyboard('{Enter}');
    expect(screen.queryByTestId('prepare-block-panel')).not.toBeInTheDocument();
    const open = within(row).getByRole('link', {
      name: m.row_actions_view_label({ name: 'Sunday · Night' }),
    });
    open.focus();
    await user.keyboard('{Enter}');
    expect(
      await screen.findByRole('heading', { name: 'Sunday · Night' }),
    ).toHaveFocus();
    expect(screen.getByTestId('prepare-block-panel')).toBeInTheDocument();
  });

  it('switches blocks in the same panel only after the dirty draft is discarded', async () => {
    const user = userEvent.setup();
    const { router } = renderRoute({
      initialPath: EDITOR_PATH,
      churchTimezone: 'America/Sao_Paulo',
    });
    const stage = await screen.findByRole('spinbutton', {
      name: /Singer.*Stage|Stage.*Singer/,
    });
    await user.type(stage, '9');
    await user.click(
      screen.getByTestId(`prepare-event-time-block-row-${MORNING_ID}`),
    );
    expect(await screen.findByRole('alertdialog')).toHaveTextContent(
      m.prepare_block_leave_title(),
    );
    await user.click(
      screen.getByRole('button', { name: m.prepare_block_stay() }),
    );
    expect(stage).toHaveValue(29);
    expect(router.state.location.pathname).toBe(EDITOR_PATH);
    await user.click(
      screen.getByTestId(`prepare-event-time-block-row-${MORNING_ID}`),
    );
    await user.click(
      screen.getByRole('button', { name: m.prepare_block_leave() }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Sunday · Morning' }),
    ).toHaveFocus();
    expect(
      screen.queryByRole('heading', { name: 'Sunday · Night' }),
    ).not.toBeInTheDocument();
    expect(api.saveEventTimeBlockPreparation).not.toHaveBeenCalled();
  });

  it('saves and opens the next block straight away, focus on its title', async () => {
    const user = userEvent.setup();
    api.saveEventTimeBlockPreparation.mockResolvedValue(BLOCK);
    const { router } = renderRoute({
      initialPath: EDITOR_PATH,
      churchTimezone: 'America/Sao_Paulo',
    });
    const stage = await screen.findByRole('spinbutton', {
      name: /Singer.*Stage|Stage.*Singer/,
    });
    const saveAndNext = screen.getByRole('button', {
      name: m.prepare_save_and_next(),
    });
    expect(saveAndNext).toBeDisabled();
    await user.type(stage, '9');
    await user.click(saveAndNext);
    expect(api.saveEventTimeBlockPreparation).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByRole('heading', { name: 'Sunday · Morning' }),
    ).toHaveFocus();
    expect(router.state.location.pathname).toBe(
      `${LIST_PATH}/slots/${MORNING_ID}`,
    );
    // The last block has no next one to go to.
    expect(
      screen.queryByRole('button', { name: m.prepare_save_and_next() }),
    ).not.toBeInTheDocument();
  });

  it('keeps a pending save in its panel when another block is chosen', async () => {
    api.saveEventTimeBlockPreparation.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    const { router } = renderRoute({
      initialPath: EDITOR_PATH,
      churchTimezone: 'America/Sao_Paulo',
    });
    const stage = await screen.findByRole('spinbutton', {
      name: /Singer.*Stage|Stage.*Singer/,
    });
    await user.type(stage, '9');
    await user.click(
      screen.getByRole('button', { name: m.usual_setup_save() }),
    );
    await user.click(
      screen.getByTestId(`prepare-event-time-block-row-${MORNING_ID}`),
    );
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(m.prepare_block_pending_navigation());
    expect(
      within(dialog).getByRole('button', { name: m.prepare_block_leave() }),
    ).toBeDisabled();
    await user.click(
      within(dialog).getByRole('button', { name: m.prepare_block_stay() }),
    );
    expect(router.state.location.pathname).toBe(EDITOR_PATH);
    expect(stage).toHaveValue(29);
  });

  it('refreshes the retained Ask preview after a successful Save', async () => {
    api.saveEventTimeBlockPreparation.mockResolvedValue(BLOCK);
    const user = userEvent.setup();
    renderRoute({
      initialPath: EDITOR_PATH,
      churchTimezone: 'America/Sao_Paulo',
    });
    const stage = await screen.findByRole('spinbutton', {
      name: /Singer.*Stage|Stage.*Singer/,
    });
    await waitFor(() => expect(api.getAskPreview).toHaveBeenCalled());
    const previews = api.getAskPreview.mock.calls.length;
    await user.type(stage, '9');
    await user.click(
      screen.getByRole('button', { name: m.usual_setup_save() }),
    );
    await waitFor(() =>
      expect(
        screen.queryByTestId('prepare-block-panel'),
      ).not.toBeInTheDocument(),
    );
    expect(api.getAskPreview.mock.calls.length).toBeGreaterThan(previews);
  });

  it('closes the panel on Cancel and returns focus to the block row in the same list context', async () => {
    const user = userEvent.setup();
    const { router } = renderRoute({
      initialPath: LIST_PATH,
      churchTimezone: 'America/Sao_Paulo',
    });
    const filter = await screen.findByRole('textbox', {
      name: m.prepare_filter_name(),
    });
    await user.type(filter, 'Sun');
    await user.click(
      screen.getByTestId(`prepare-event-time-block-row-${BLOCK_ID}`),
    );
    await user.click(
      await screen.findByRole('button', { name: m.usual_setup_cancel() }),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe(LIST_PATH));
    await waitFor(() =>
      expect(
        screen.getByTestId(`prepare-event-time-block-row-${BLOCK_ID}`),
      ).toHaveFocus(),
    );
    expect(screen.queryByTestId('prepare-block-panel')).not.toBeInTheDocument();
    expect(scroll.mock.contexts).toContain(
      screen.getByTestId(`prepare-event-time-block-row-${BLOCK_ID}`),
    );
    expect(filter).toHaveValue('Sun');
  });
});

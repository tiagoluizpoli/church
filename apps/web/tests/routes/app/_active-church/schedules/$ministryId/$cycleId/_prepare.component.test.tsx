import { m } from '@church/i18n/messages';
import { getLocale, overwriteGetLocale } from '@church/i18n/runtime';
import {
  formatWeekdayShort,
  parseCalendarDay,
  parseInstant,
  setTestClock,
} from '@lunalabs/time';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  BLOCK,
  CYCLE_ID,
  EVENT,
  MINISTRY_ID,
  ROLES,
  SCHEDULE,
  SECTORS,
} from '@/tests/features/scheduling/components/prepare/preparation-block.fixtures';
import { activeChurchApiMock } from '@/tests/setup/active-church';
import { callerCapabilitiesFixture } from '@/tests/setup/caller-capabilities';
import { pickCalendarDate } from '@/tests/setup/date-picker';
import { startHangingRefetch } from '@/tests/setup/refetch';
import { renderRoute } from '@/tests/setup/render-route';

// The fixtures are dated: pin now() before them, whatever day the suite runs.
beforeEach(() => {
  setTestClock({
    instant: parseInstant({ value: '2026-12-26T12:00:00.000Z' }),
  });
});

const api = vi.hoisted(() => ({
  getAskPreview: vi.fn(),
  getCycleAvailabilityStatus: vi.fn(),
  askScheduleAvailability: vi.fn(),
  listMinistries: vi.fn(),
  listScheduleSummaries: vi.fn(),
  getCycleParticipation: vi.fn(),
  getSchedule: vi.fn(),
  listSectors: vi.fn(),
  listMinistryRoles: vi.fn(),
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
vi.mock('@/components/app-shell', () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('@/components/ui/sonner', () => ({ Toaster: () => null }));

afterEach(() => overwriteGetLocale(() => 'pt-BR'));

beforeEach(() => {
  vi.clearAllMocks();
  api.getCycleAvailabilityStatus.mockResolvedValue({
    asked: 151,
    confirmed: 1,
    counts: { pending: 150, available: 1, partial: 0, unavailable: 0 },
    answerBy: null,
    remindAvailableAt: null,
    statuses: [],
    nextCursor: null,
  });
  api.askScheduleAvailability.mockReset();
  api.getAskPreview.mockResolvedValue({
    eligibleVolunteerCount: 34,
    shiftCount: 12,
    eventCount: 9,
    flaggedBlocks: [],
    rolesWithoutHolders: [],
  });
  api.listMinistries.mockRejectedValue(new Error('admin-only read'));
  api.listScheduleSummaries.mockResolvedValue({ cycles: [] });
  api.getCycleParticipation.mockResolvedValue({
    events: [EVENT],
    dayMarkers: ['2027-01-03'],
    totals: { blocks: 1, needsAttention: 0 },
  });
  api.getSchedule.mockResolvedValue(SCHEDULE);
  api.listSectors.mockResolvedValue({ sectors: SECTORS });
  api.listMinistryRoles.mockResolvedValue({ roles: ROLES });
  activeChurchApiMock.listActiveChurchOptions.mockResolvedValue({
    churches: [],
  });
});

it('leads the action row with the screen switch, Pedir disponibilidade at its other end', async () => {
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  const screens = await screen.findByRole('navigation', {
    name: m.schedule_switch_label(),
  });
  const row = screen.getByTestId('prepare-action-row');
  const switchRow = screen.getByTestId('schedule-screen-switch-row');
  // One row: the switch first, then the actions pushed to its end.
  expect(row.children).toHaveLength(2);
  expect(row.firstElementChild).toBe(switchRow);
  expect(switchRow).toContainElement(screens);
  const actions = row.lastElementChild as HTMLElement;
  expect(actions).not.toContainElement(screens);
  expect(actions).toHaveClass('lg:ml-auto');
  expect(
    within(actions).getByRole('button', { name: m.prepare_ask() }),
  ).toBeVisible();
});

it('puts the Schedule actions at the end of their row with 44px touch targets on phones and desktop density elsewhere', async () => {
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  const row = await screen.findByTestId('prepare-action-row');
  expect(row).toHaveClass('flex', 'flex-wrap', 'items-center');
  expect(row).not.toHaveClass('justify-end');
  const group = row.lastElementChild as HTMLElement;
  // The group goes flush right on desktop and wraps under the switch below `lg`.
  expect(group).toHaveClass('flex', 'flex-wrap', 'items-center', 'lg:ml-auto');
  const actions = group.firstElementChild as HTMLElement;
  // No box of its own: the actions join the group they sit in.
  expect(actions).toHaveClass('contents');
  expect(actions).toHaveClass(
    'max-md:[&_a]:min-h-11',
    'max-md:[&_button]:min-h-11',
  );
  expect(actions).toHaveClass(
    'max-md:[&_a]:text-sm',
    'max-md:[&_button]:text-sm',
  );
  expect(actions).not.toHaveClass('[&_a]:min-h-11', '[&_button]:min-h-11');
});

it('shows a leader-callable Schedule with a link to edit one Time block and no inline or batched controls', async () => {
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  const row = await screen.findByTestId(
    'prepare-event-time-block-row-33333333-3333-4333-8333-333333333333',
  );
  expect(row).toHaveAttribute(
    'href',
    `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}/slots/33333333-3333-4333-8333-333333333333`,
  );
  expect(
    screen.getByRole('button', {
      name: m.prepare_filters_toggle_none(),
    }),
  ).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(within(row).queryByRole('spinbutton')).not.toBeInTheDocument();
  expect(
    screen.queryByTestId('save-and-ask-availability-button'),
  ).not.toBeInTheDocument();
  const screens = screen.getByRole('navigation', {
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
    `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
  );
  expect(prepare).toHaveAttribute('aria-current', 'page');
  expect(assign).toHaveAttribute(
    'href',
    `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}/assign`,
  );
  expect(assign).not.toHaveAttribute('aria-current');
  // The switch replaced the old one-way link to Montar escala.
  expect(screen.queryByTestId('open-assign-link')).not.toBeInTheDocument();
  expect(api.listMinistries).not.toHaveBeenCalled();
  expect(api.listScheduleSummaries).not.toHaveBeenCalled();
});

it('shows a read-only Schedule for a past Cycle with navigation to view the block', async () => {
  api.getSchedule.mockResolvedValue({
    ...SCHEDULE,
    cycle: { ...SCHEDULE.cycle, state: 'past' },
  });
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  expect(await screen.findByText(m.prepare_block_read_only())).toBeVisible();
  expect(
    screen.queryByRole('button', { name: m.prepare_ask() }),
  ).not.toBeInTheDocument();
  expect(api.getAskPreview).not.toHaveBeenCalled();
  expect(
    screen.getByTestId(
      `prepare-event-time-block-row-${BLOCK.eventTimeBlock.id}`,
    ),
  ).toHaveAttribute('href');
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
});

it('keeps a published Schedule preparable without asking again, so an added Event can be staffed', async () => {
  api.getSchedule.mockResolvedValue({ ...SCHEDULE, stage: 'published' });
  api.getCycleParticipation.mockResolvedValue({
    dayMarkers: ['2027-01-03'],
    totals: { blocks: 1, needsAttention: 0 },
    events: [
      {
        ...EVENT,
        participation: { ...EVENT.participation, state: 'published' },
      },
    ],
  });
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  expect(
    await screen.findByTestId(
      `prepare-event-time-block-row-${BLOCK.eventTimeBlock.id}`,
    ),
  ).toHaveAttribute('href');
  expect(screen.queryByText(m.prepare_block_read_only())).toBeNull();
  expect(
    screen.queryByRole('button', { name: m.prepare_ask() }),
  ).not.toBeInTheDocument();
});

it.each([
  'asking',
  'assigning',
  'published',
] as const)('offers no Publicar and no Enviar atualizações while %s: both live on Montar escala', async (stage) => {
  api.getSchedule.mockResolvedValue({
    ...SCHEDULE,
    stage,
    gapCount: 1,
    affectedVolunteerCount: 2,
  });
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  await screen.findByTestId('schedule-screen-switch-row');
  expect(
    screen.queryByRole('button', { name: m.builder_ui_publish() }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', {
      name: m.builder_send_updates({ count: 2 }),
    }),
  ).not.toBeInTheDocument();
});

it('keeps only the screen switch in the action row once availability is asked: nothing else to offer', async () => {
  api.getSchedule.mockResolvedValue({ ...SCHEDULE, stage: 'asking' });
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  const switchRow = await screen.findByTestId('schedule-screen-switch-row');
  const row = screen.getByTestId('prepare-action-row');
  expect(row.children).toHaveLength(1);
  expect(row.firstElementChild).toBe(switchRow);
  expect(
    within(row).queryByRole('button', { name: m.prepare_ask() }),
  ).toBeNull();
});

it('keeps the screen switch on its own row once availability is asked', async () => {
  api.getSchedule.mockResolvedValue({ ...SCHEDULE, stage: 'asking' });
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  const switchRow = await screen.findByTestId('schedule-screen-switch-row');
  expect(
    within(switchRow).getByRole('navigation', {
      name: m.schedule_switch_label(),
    }),
  ).toBeInTheDocument();
});

it('counts the served days, blocks of all and Shifts beside the stage and "precisa de atenção": every people count lives on Montar escala', async () => {
  api.getSchedule.mockResolvedValue({
    ...SCHEDULE,
    stage: 'published',
    openSwapRequestCount: 2,
    affectedVolunteerCount: 3,
  });
  api.getCycleAvailabilityStatus.mockResolvedValue({
    asked: 18,
    confirmed: 12,
    counts: { pending: 6, available: 10, partial: 2, unavailable: 0 },
    answerBy: '2027-01-02',
    remindAvailableAt: null,
    statuses: [],
    nextCursor: null,
  });
  const block = (
    id: string,
    startTime: string,
    shifts: number,
    state: { included?: boolean; cancelled?: boolean } = {},
  ) => ({
    ...BLOCK,
    ...state,
    eventTimeBlock: { ...BLOCK.eventTimeBlock, id, startTime },
    shifts: Array.from({ length: shifts }, (_, index) => ({
      ...BLOCK.shifts[0],
      id: `${id}-shift-${index}`,
    })),
  });
  api.getCycleParticipation.mockResolvedValue({
    events: [
      {
        ...EVENT,
        eventTimeBlocks: [
          // 22:00 on the 3rd in São Paulo, though the 4th in UTC.
          BLOCK,
          // The 4th, morning: a second church day.
          block('block-2', '2027-01-04T12:00:00.000Z', 2),
          // Not served, and cancelled: neither is a day or a Shift.
          block('block-3', '2027-01-05T12:00:00.000Z', 1, { included: false }),
          block('block-4', '2027-01-06T12:00:00.000Z', 1, { cancelled: true }),
        ],
      },
    ],
    dayMarkers: ['2027-01-03'],
    totals: { blocks: 4, needsAttention: 2 },
  });
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  const stage = await screen.findByTestId('prepare-stat-stage');
  expect(stage).toHaveTextContent(`${m.prepare_stage_label()}Publicada`);
  expect(screen.getByTestId('prepare-stat-days')).toHaveTextContent(
    `${m.prepare_stat_days()}2`,
  );
  // Served of every block not cancelled.
  expect(screen.getByTestId('prepare-stat-blocks')).toHaveTextContent(
    `${m.prepare_stat_blocks()}${m.prepare_stat_served_of({ served: 2, total: 3 })}`,
  );
  expect(screen.getByTestId('prepare-stat-shifts')).toHaveTextContent(
    `${m.builder_header_shifts()}3`,
  );
  const attention = screen.getByTestId('prepare-stat-attention');
  expect(attention).toHaveTextContent(`${m.prepare_attention_label()}2`);
  const chips = stage.parentElement as HTMLElement;
  // Stage, Dias, Blocos, Turnos, and the attention chip in its toggle button.
  expect(chips.children).toHaveLength(5);
  expect(within(chips).queryByText(m.answers_title())).toBeNull();
  expect(within(chips).queryByText(m.answers_deadline())).toBeNull();
  expect(screen.queryByTestId('prepare-stat-answers')).not.toBeInTheDocument();
  expect(screen.queryByTestId('prepare-stat-deadline')).not.toBeInTheDocument();
  expect(screen.queryByTestId('prepare-stat-swaps')).not.toBeInTheDocument();
  expect(screen.queryByTestId('prepare-stat-unsent')).not.toBeInTheDocument();
});

it("keeps the whole Schedule's counts in the header while a list filter is active", async () => {
  const secondBlock = {
    ...BLOCK,
    eventTimeBlock: {
      ...BLOCK.eventTimeBlock,
      id: 'block-2',
      startTime: '2027-01-04T12:00:00.000Z',
    },
    shifts: [
      { ...BLOCK.shifts[0], id: 'block-2-shift-0' },
      { ...BLOCK.shifts[0], id: 'block-2-shift-1' },
    ],
  };
  // The filtered read holds only the first block; the whole Schedule has both.
  api.getCycleParticipation.mockImplementation(async (_cycleId, params) => ({
    events: [
      {
        ...EVENT,
        eventTimeBlocks: params.q ? [BLOCK] : [BLOCK, secondBlock],
      },
    ],
    dayMarkers: ['2027-01-03'],
    totals: { blocks: 2, needsAttention: 0 },
  }));
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}?q=Ana`,
    churchTimezone: 'America/Sao_Paulo',
  });

  expect(
    await screen.findByTestId(
      `prepare-event-time-block-row-${BLOCK.eventTimeBlock.id}`,
    ),
  ).toBeVisible();
  expect(api.getCycleParticipation).toHaveBeenCalledWith(
    CYCLE_ID,
    expect.objectContaining({ q: 'Ana' }),
  );
  expect(await screen.findByTestId('prepare-stat-days')).toHaveTextContent(
    `${m.prepare_stat_days()}2`,
  );
  expect(screen.getByTestId('prepare-stat-blocks')).toHaveTextContent(
    `${m.prepare_stat_blocks()}${m.prepare_stat_served_of({ served: 2, total: 2 })}`,
  );
  expect(screen.getByTestId('prepare-stat-shifts')).toHaveTextContent(
    `${m.builder_header_shifts()}3`,
  );
  // The list still shows the filtered rows only.
  expect(
    screen.queryByTestId('prepare-event-time-block-row-block-2'),
  ).toBeNull();
});

it('offers no link to the swap requests: they open on Montar escala', async () => {
  api.getSchedule.mockResolvedValue({
    ...SCHEDULE,
    stage: 'published',
    openSwapRequestCount: 2,
  });
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  await screen.findByTestId('schedule-screen-switch-row');
  expect(screen.queryByTestId('swap-requests-link')).not.toBeInTheDocument();
  expect(screen.queryByText(/Pedidos de troca/)).toBeNull();
});

it.each([
  [
    'to_prepare',
    'Escolha os horários em que o ministério serve e quantas pessoas cada um precisa. Depois, peça a disponibilidade.',
  ],
  [
    'not_serving',
    'Escolha os horários em que o ministério serve e quantas pessoas cada um precisa. Depois, peça a disponibilidade.',
  ],
  [
    'asking',
    'A disponibilidade já foi pedida. Aqui você ainda pode mudar quais horários o ministério serve.',
  ],
  [
    'assigning',
    'A disponibilidade já foi pedida. Aqui você ainda pode mudar quais horários o ministério serve.',
  ],
  [
    'published',
    'A escala já foi publicada. Aqui você ainda pode incluir horários, como os de um evento novo.',
  ],
] as const)('describes the %s Schedule page by picking and asking only', async (stage, description) => {
  api.getSchedule.mockResolvedValue({ ...SCHEDULE, stage });
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  await screen.findByTestId('schedule-screen-switch-row');
  const page = screen.getByTestId('prepare-workspace-page');
  expect(
    within(page).getByText(`01/01/2027 – 31/01/2027 · ${description}`),
  ).toBeVisible();
  // Nothing that moved to Montar escala.
  expect(
    within(page).queryByText(/cobertura|lembre|publicar|atualizações/i),
  ).toBeNull();
});

it('shows no availability coverage on a block: Montar escala counts who is available', async () => {
  api.getSchedule.mockResolvedValue({ ...SCHEDULE, stage: 'assigning' });
  api.getCycleParticipation.mockResolvedValue({
    events: [
      {
        ...EVENT,
        eventTimeBlocks: [
          { ...BLOCK, answerCoverage: { available: 2, needed: 5 } },
        ],
      },
    ],
    dayMarkers: ['2027-01-03'],
    totals: { blocks: 1, needsAttention: 0 },
  });
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  const row = await screen.findByTestId(
    `prepare-event-time-block-row-${BLOCK.eventTimeBlock.id}`,
  );
  const page = screen.getByTestId('prepare-workspace-page');
  expect(row).toBeVisible();
  expect(within(page).queryByText(/2 disponíveis de 5/)).toBeNull();
  expect(
    within(page).queryByRole('button', { name: /Como ler a cobertura/ }),
  ).toBeNull();
});

it('distinguishes an empty Schedule from filters with no matches', async () => {
  api.getCycleParticipation.mockResolvedValue({
    events: [],
    dayMarkers: [],
    totals: { blocks: 0, needsAttention: 0 },
  });
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  expect(await screen.findByText(m.prepare_empty())).toBeVisible();
  expect(screen.queryByText(m.prepare_filter_empty())).not.toBeInTheDocument();
});

it('opens the nested block page with no page-level leave confirmation', async () => {
  const user = userEvent.setup();
  const { router } = renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  await user.click(
    await screen.findByTestId(
      `prepare-event-time-block-row-${BLOCK.eventTimeBlock.id}`,
    ),
  );
  expect(
    await screen.findByRole('checkbox', { name: m.usual_setup_serves_label() }),
  ).toBeVisible();
  expect(router.state.location.pathname).toBe(
    `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}/slots/${BLOCK.eventTimeBlock.id}`,
  );
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  // An open block is still the Schedule page: Horários stays current.
  expect(
    within(
      screen.getByRole('navigation', { name: m.schedule_switch_label() }),
    ).getByRole('link', { name: m.schedule_switch_prepare() }),
  ).toHaveAttribute('aria-current', 'page');
});

it('queries name and day filters on the server and retains unfiltered day markers and totals', async () => {
  const user = userEvent.setup();
  api.getCycleParticipation.mockImplementation(async (_cycleId, params) => ({
    events: params.q || params.day === '2027-01-04' ? [] : [EVENT],
    dayMarkers: ['2027-01-03'],
    totals: { blocks: 1, needsAttention: 1 },
  }));
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  await screen.findByTestId(
    `prepare-event-time-block-row-${BLOCK.eventTimeBlock.id}`,
  );
  await user.click(
    screen.getByRole('button', {
      name: m.prepare_filters_toggle_none(),
    }),
  );
  const filter = screen.getByRole('textbox', { name: m.prepare_filter_name() });
  await user.type(filter, 'missing');
  expect(
    await screen.findByText(
      m.prepare_filtered_description({ filters: 'missing' }),
    ),
  ).toBeVisible();
  expect(api.getCycleParticipation).toHaveBeenLastCalledWith(CYCLE_ID, {
    ministryId: MINISTRY_ID,
    day: undefined,
    q: 'missing',
    timeMode: 'starts',
    timeFrom: undefined,
    timeTo: undefined,
    needsAttention: undefined,
  });
  expect(screen.getByTestId('prepare-stat-attention')).toHaveTextContent('1');
  await user.clear(filter);
  expect(
    await screen.findByTestId(
      `prepare-event-time-block-row-${BLOCK.eventTimeBlock.id}`,
    ),
  ).toBeVisible();
  await user.click(screen.getByTestId('prepare-calendar-day-2027-01-04'));
  const dayFilter = m.prepare_filter_day_selected({
    day: `${formatWeekdayShort({ day: parseCalendarDay({ value: '2027-01-04' }), locale: getLocale() })} 04/01`,
  });
  expect(
    await screen.findByText(
      m.prepare_filtered_description({ filters: dayFilter }),
    ),
  ).toBeVisible();
  expect(screen.getByTestId('prepare-filter-summary')).toHaveTextContent(
    `${m.prepare_filtered_count_other({ count: 0 })}${dayFilter}`,
  );
  await user.click(screen.getByTestId('prepare-calendar-day-2027-01-03'));
  expect(
    await screen.findByTestId(
      `prepare-event-time-block-row-${BLOCK.eventTimeBlock.id}`,
    ),
  ).toBeVisible();
});

it('keeps previous rows mounted during a filter request', async () => {
  const user = userEvent.setup();
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  await screen.findByTestId(
    `prepare-event-time-block-row-${BLOCK.eventTimeBlock.id}`,
  );
  api.getCycleParticipation.mockReturnValue(new Promise(() => {}));
  await user.click(
    screen.getByRole('button', {
      name: m.prepare_filters_toggle_none(),
    }),
  );
  await user.type(
    screen.getByRole('textbox', { name: m.prepare_filter_name() }),
    'a',
  );
  expect(
    screen.getByTestId(
      `prepare-event-time-block-row-${BLOCK.eventTimeBlock.id}`,
    ),
  ).toBeVisible();
  expect(
    screen.queryByRole('status', { name: m.schedules_loading() }),
  ).not.toBeInTheDocument();
});

it.each([
  'schedules',
  'participation',
] as const)('shows no-access for a forbidden %s read', async (read) => {
  const query =
    read === 'schedules' ? api.getSchedule : api.getCycleParticipation;
  query.mockRejectedValue({ isAxiosError: true, response: { status: 403 } });
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  expect(await screen.findByText(m.shell_no_access())).toBeVisible();
  expect(screen.queryByText(m.prepare_empty())).not.toBeInTheDocument();
  expect(screen.queryByText(m.error_not_found())).not.toBeInTheDocument();
});

it.each([
  'scoped-list',
  'participation',
] as const)('shows not-found when the Schedule is absent from %s', async (read) => {
  if (read === 'scoped-list')
    api.getSchedule.mockRejectedValue({
      isAxiosError: true,
      response: { status: 404 },
    });
  else
    api.getCycleParticipation.mockRejectedValue({
      isAxiosError: true,
      response: { status: 404 },
    });
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  expect(await screen.findByText(m.error_not_found())).toBeVisible();
  expect(screen.queryByText(m.prepare_empty())).not.toBeInTheDocument();
  expect(
    screen.queryByTestId('prepare-retryable-error-state'),
  ).not.toBeInTheDocument();
});

it.each([
  'schedules',
  'participation',
] as const)('shows a retryable %s error and recovers to the Schedule', async (read) => {
  const user = userEvent.setup();
  const query =
    read === 'schedules' ? api.getSchedule : api.getCycleParticipation;
  query.mockRejectedValue(new Error('Network unavailable'));
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  expect(await screen.findByText(m.prepare_schedule_error())).toBeVisible();
  expect(screen.queryByText(m.prepare_empty())).not.toBeInTheDocument();
  api.getSchedule.mockResolvedValue(SCHEDULE);
  api.getCycleParticipation.mockResolvedValue({
    events: [EVENT],
    dayMarkers: ['2027-01-03'],
    totals: { blocks: 1, needsAttention: 0 },
  });
  await user.click(screen.getByRole('button', { name: m.schedules_retry() }));
  expect(
    await screen.findByTestId(
      `prepare-event-time-block-row-${BLOCK.eventTimeBlock.id}`,
    ),
  ).toBeVisible();
});

it('shows translated loading feedback until the prepare read resolves', async () => {
  let resolveRead: (value: {
    events: (typeof EVENT)[];
    dayMarkers: string[];
    totals: { blocks: number; needsAttention: number };
  }) => void = () => {};
  api.getCycleParticipation.mockReturnValue(
    new Promise((resolve) => {
      resolveRead = resolve;
    }),
  );
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  expect(
    await screen.findByRole('status', { name: m.schedules_loading() }),
  ).toHaveAttribute('aria-busy', 'true');
  expect(screen.queryByText(m.prepare_empty())).not.toBeInTheDocument();
  await act(async () =>
    resolveRead({
      events: [EVENT],
      dayMarkers: ['2027-01-03'],
      totals: { blocks: 1, needsAttention: 0 },
    }),
  );
  expect(
    await screen.findByTestId(
      `prepare-event-time-block-row-${BLOCK.eventTimeBlock.id}`,
    ),
  ).toBeVisible();
});

it('keeps the prepare rows on screen while a refetch is in flight', async () => {
  api.getCycleParticipation.mockResolvedValue({
    events: [EVENT],
    dayMarkers: ['2027-01-03'],
    totals: { blocks: 1, needsAttention: 0 },
  });
  const { queryClient } = renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  const rowId = `prepare-event-time-block-row-${BLOCK.eventTimeBlock.id}`;
  expect(await screen.findByTestId(rowId)).toBeVisible();

  await startHangingRefetch({
    queryClient,
    read: api.getCycleParticipation,
  });

  expect(screen.getByTestId(rowId)).toBeVisible();
  expect(
    screen.queryByRole('status', { name: m.schedules_loading() }),
  ).not.toBeInTheDocument();
});

it.each([
  'schedules',
  'participation',
] as const)('scrolls to the hash row after the delayed %s read resolves', async (read) => {
  let resolveRead: () => void = () => {};
  const pendingRead = new Promise<void>((resolve) => {
    resolveRead = resolve;
  });
  const query =
    read === 'schedules' ? api.getSchedule : api.getCycleParticipation;
  const response =
    read === 'schedules'
      ? SCHEDULE
      : {
          events: [EVENT],
          dayMarkers: ['2027-01-03'],
          totals: { blocks: 1, needsAttention: 0 },
        };
  query.mockReturnValue(pendingRead.then(() => response));
  const scroll = vi.fn();
  const previous = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = scroll;
  const lookup = vi.spyOn(document, 'getElementById');
  try {
    const { router } = renderRoute({
      initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}#event-time-block-${BLOCK.eventTimeBlock.id}`,
      churchTimezone: 'America/Sao_Paulo',
    });
    await screen.findByRole('status', { name: m.schedules_loading() });
    await waitFor(() => expect(router.state.status).toBe('idle'));
    await waitFor(() =>
      expect(lookup).toHaveBeenCalledWith(
        `event-time-block-${BLOCK.eventTimeBlock.id}`,
      ),
    );
    await act(async () => resolveRead());
    const row = await screen.findByTestId(
      `prepare-event-time-block-row-${BLOCK.eventTimeBlock.id}`,
    );
    await waitFor(() => expect(scroll.mock.contexts).toContain(row));
  } finally {
    lookup.mockRestore();
    HTMLElement.prototype.scrollIntoView = previous;
  }
});

it('disables Ask while Shifts are flagged and links the affected rows in Church Timezone', async () => {
  api.getAskPreview.mockResolvedValue({
    eligibleVolunteerCount: 34,
    shiftCount: 12,
    eventCount: 9,
    flaggedBlocks: [
      {
        eventTimeBlockId: BLOCK.eventTimeBlock.id,
        startsAt: BLOCK.eventTimeBlock.startTime,
      },
    ],
    rolesWithoutHolders: [],
  });
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  await screen.findByText(m.prepare_ask_flagged());
  const ask = screen.getByRole('button', { name: m.prepare_ask() });
  expect(ask).toBeDisabled();
  expect(screen.getByText(m.prepare_ask_flagged())).toBeVisible();
  expect(
    screen.getByRole('link', { name: '03/01/2027 22:00' }),
  ).toHaveAttribute(
    'href',
    `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}/slots/${BLOCK.eventTimeBlock.id}`,
  );
});

// An all-cancelled Schedule reads as `not_serving`; a live block with no Shifts stays `to_prepare`.
it.each([
  'to_prepare',
  'not_serving',
])('shows Ask disabled with its reason when a %s Schedule has no live Shifts', async (stage) => {
  const user = userEvent.setup();
  api.getSchedule.mockResolvedValue({ ...SCHEDULE, stage });
  api.getAskPreview.mockResolvedValue({
    eligibleVolunteerCount: 0,
    shiftCount: 0,
    eventCount: 0,
    flaggedBlocks: [],
    rolesWithoutHolders: [],
  });
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  expect(await screen.findByText(m.prepare_ask_no_live_shifts())).toBeVisible();
  const ask = screen.getByRole('button', { name: m.prepare_ask() });
  expect(ask).toHaveAttribute('aria-disabled', 'true');
  expect(ask).toHaveAccessibleDescription(m.prepare_ask_no_live_shifts());
  expect(ask).toBeEnabled();
  ask.focus();
  expect(ask).toHaveFocus();
  await user.click(ask);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('previews counts and unheld Roles with People and Invitations links that open in new tabs', async () => {
  const user = userEvent.setup();
  api.getAskPreview.mockResolvedValue({
    eligibleVolunteerCount: 34,
    shiftCount: 12,
    eventCount: 9,
    flaggedBlocks: [],
    rolesWithoutHolders: [
      { roleId: 'guitar', roleName: 'Guitarrista', shiftCount: 3 },
      { roleId: 'keys', roleName: 'Tecladista', shiftCount: 1 },
    ],
  });
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  const ask = await screen.findByRole('button', { name: m.prepare_ask() });
  await waitFor(() => expect(ask).toBeEnabled());
  expect(ask).not.toHaveAttribute('aria-disabled');
  expect(
    screen.queryByText(m.prepare_ask_no_live_shifts()),
  ).not.toBeInTheDocument();
  await user.click(ask);
  const dialog = await screen.findByRole('dialog');
  expect(dialog).toHaveTextContent(
    m.prepare_ask_counts({
      volunteers: '34 Voluntários',
      shifts: '12 Turnos',
      events: '9 Eventos',
    }),
  );
  expect(dialog).toHaveTextContent(
    m.prepare_ask_role_warning({ role: 'Guitarrista', shifts: '3 Turnos' }),
  );
  expect(dialog).toHaveTextContent(
    m.prepare_ask_role_warning({ role: 'Tecladista', shifts: '1 Turno' }),
  );
  for (const [label, href] of [
    [m.nav_people(), '/app/people'],
    [m.nav_invitations(), '/app/people/invitations'],
  ]) {
    const links = within(dialog).getAllByRole('link', { name: label });
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link).toHaveAttribute('href', href);
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
  }
  expect(
    within(dialog).getByRole('button', { name: m.prepare_ask_deadline() }),
  ).toBeVisible();
});

it('keeps the dialog confirmation disabled and explains when no Volunteers are eligible', async () => {
  const user = userEvent.setup();
  api.getAskPreview.mockResolvedValue({
    eligibleVolunteerCount: 0,
    shiftCount: 1,
    eventCount: 1,
    flaggedBlocks: [],
    rolesWithoutHolders: [],
  });
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  const ask = await screen.findByRole('button', { name: m.prepare_ask() });
  await waitFor(() => expect(ask).toBeEnabled());
  await user.click(ask);
  const dialog = await screen.findByRole('dialog');
  expect(dialog).toHaveTextContent(
    m.prepare_ask_counts({
      volunteers: '0 Voluntários',
      shifts: '1 Turno',
      events: '1 Evento',
    }),
  );
  expect(dialog).toHaveTextContent(m.prepare_ask_zero_eligible());
  const confirm = within(dialog).getByRole('button', { name: m.prepare_ask() });
  expect(confirm).toBeDisabled();
  await user.click(confirm);
  expect(api.askScheduleAvailability).not.toHaveBeenCalled();
});

it.each([
  false,
  true,
])('asks once with a selected Deadline (cleared: %s), refreshes Schedules and enters asking', async (clearDeadline) => {
  const user = userEvent.setup();
  let finishAsk: () => void = () => {};
  api.askScheduleAvailability.mockImplementation(
    () =>
      new Promise((resolve) => {
        finishAsk = () => {
          api.getSchedule.mockResolvedValue({
            ...SCHEDULE,
            stage: 'asking',
            asking: { confirmed: 0, asked: 34 },
          });
          api.getCycleParticipation.mockResolvedValue({
            dayMarkers: ['2027-01-03'],
            totals: { blocks: 1, needsAttention: 0 },
            events: [
              {
                ...EVENT,
                participation: {
                  ...EVENT.participation,
                  state: 'availability_requested',
                },
              },
            ],
          });
          resolve({
            createdCheckCount: 34,
            notifiedVolunteerCount: 34,
            rolesWithoutHolders: [],
          });
        };
      }),
  );
  const { queryClient } = renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  const ask = await screen.findByRole('button', { name: m.prepare_ask() });
  await waitFor(() => expect(ask).toBeEnabled());
  await user.click(ask);
  const dialog = await screen.findByRole('dialog');
  await pickCalendarDate({
    user,
    trigger: screen.getByTestId('prepare-ask-deadline'),
    date: '2027-01-02',
  });
  expect(screen.getByTestId('prepare-ask-deadline')).toHaveTextContent(
    '02/01/2027',
  );
  if (clearDeadline) {
    await user.click(
      screen.getByRole('button', { name: m.date_picker_clear() }),
    );
    expect(screen.getByTestId('prepare-ask-deadline')).toHaveTextContent(
      m.date_picker_placeholder(),
    );
  }
  await user.click(
    within(dialog).getByRole('button', { name: m.prepare_ask() }),
  );
  await waitFor(() =>
    expect(api.askScheduleAvailability).toHaveBeenCalledWith(
      CYCLE_ID,
      clearDeadline
        ? { ministryId: MINISTRY_ID }
        : { ministryId: MINISTRY_ID, answerBy: '2027-01-02' },
    ),
  );
  expect(
    within(dialog).getByRole('button', { name: m.prepare_ask_pending() }),
  ).toBeDisabled();
  await user.click(
    within(dialog).getByRole('button', { name: m.prepare_ask_pending() }),
  );
  expect(api.askScheduleAvailability).toHaveBeenCalledTimes(1);
  await act(async () => finishAsk());
  expect(await screen.findByText(m.schedules_asking_stage())).toBeVisible();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: m.prepare_ask() }),
  ).not.toBeInTheDocument();
  expect(
    queryClient.getQueryData([
      'prepare-schedules',
      'one',
      MINISTRY_ID,
      CYCLE_ID,
    ]),
  ).toMatchObject({
    stage: 'asking',
  });
});

it('keeps the selected Deadline and localized refusal visible so a failed Ask can be retried', async () => {
  const user = userEvent.setup();
  api.askScheduleAvailability.mockRejectedValue({
    isAxiosError: true,
    response: {
      status: 422,
      data: {
        error: 'VALIDATION_ERROR',
        message: 'Confira o Prazo e tente novamente.',
      },
    },
  });
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  const ask = await screen.findByRole('button', { name: m.prepare_ask() });
  await waitFor(() => expect(ask).toBeEnabled());
  await user.click(ask);
  const dialog = await screen.findByRole('dialog');
  await pickCalendarDate({
    user,
    trigger: screen.getByTestId('prepare-ask-deadline'),
    date: '2027-01-02',
  });
  await user.click(
    within(dialog).getByRole('button', { name: m.prepare_ask() }),
  );
  expect(await within(dialog).findByRole('alert')).toHaveTextContent(
    'Confira o Prazo e tente novamente.',
  );
  expect(screen.getByTestId('prepare-ask-deadline')).toHaveTextContent(
    '02/01/2027',
  );
  expect(
    within(dialog).getByRole('button', { name: m.prepare_ask() }),
  ).toBeEnabled();
  expect(
    screen.queryByText(m.schedules_asking_stage()),
  ).not.toBeInTheDocument();
});

it('keeps the refusal on screen when another tab already asked, then shows the asked Schedule', async () => {
  const user = userEvent.setup();
  api.askScheduleAvailability.mockImplementation(async () => {
    api.getSchedule.mockResolvedValue({
      ...SCHEDULE,
      stage: 'asking',
      asking: { confirmed: 0, asked: 34 },
    });
    throw {
      isAxiosError: true,
      response: {
        status: 409,
        data: {
          error: 'ILLEGAL_STATE_TRANSITION',
          message: 'Esta escala já foi consultada.',
        },
      },
    };
  });
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  const ask = await screen.findByRole('button', { name: m.prepare_ask() });
  await waitFor(() => expect(ask).toBeEnabled());
  await user.click(ask);
  const dialog = await screen.findByRole('dialog');
  await user.click(
    within(dialog).getByRole('button', { name: m.prepare_ask() }),
  );
  expect(await within(dialog).findByRole('alert')).toHaveTextContent(
    'Esta escala já foi consultada.',
  );
  // Give a refresh the chance to unmount the dialog before checking it stays.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  await user.click(
    within(dialog).getByRole('button', { name: m.prepare_ask_cancel() }),
  );
  expect(await screen.findByText(m.schedules_asking_stage())).toBeVisible();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: m.prepare_ask() }),
  ).not.toBeInTheDocument();
});

it('shows the authoritative flagged-block refusal inside the dialog when another tab changes a Shift', async () => {
  const user = userEvent.setup();
  api.askScheduleAvailability.mockRejectedValue({
    isAxiosError: true,
    response: {
      status: 409,
      data: {
        error: 'ASK_BLOCKED_FLAGGED_SHIFTS',
        message: m.prepare_ask_flagged(),
        flaggedBlocks: [
          {
            eventTimeBlockId: BLOCK.eventTimeBlock.id,
            startsAt: BLOCK.eventTimeBlock.startTime,
          },
        ],
      },
    },
  });
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  const ask = await screen.findByRole('button', { name: m.prepare_ask() });
  await waitFor(() => expect(ask).toBeEnabled());
  await user.click(ask);
  const dialog = await screen.findByRole('dialog');
  await user.click(
    within(dialog).getByRole('button', { name: m.prepare_ask() }),
  );
  const link = await within(dialog).findByRole('link', {
    name: '03/01/2027 22:00',
  });
  expect(link).toHaveAttribute(
    'href',
    `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}/slots/${BLOCK.eventTimeBlock.id}`,
  );
  expect(
    within(dialog).getByRole('button', { name: m.prepare_ask() }),
  ).toBeDisabled();
});

it('keeps the Ask control on screen, disabled, while the preview refetches', async () => {
  const { queryClient } = renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  const ask = await screen.findByRole('button', { name: m.prepare_ask() });
  await waitFor(() => expect(ask).toBeEnabled());

  await startHangingRefetch({ queryClient, read: api.getAskPreview });

  expect(screen.getByRole('button', { name: m.prepare_ask() })).toBeDisabled();
  expect(
    screen.getByRole('status', { name: m.prepare_ask_loading() }),
  ).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('status', { name: m.schedules_loading() }),
  ).not.toBeInTheDocument();
});

it('keeps Ask disabled while the preview loads, then retries a failed preview', async () => {
  const user = userEvent.setup();
  let rejectPreview: (error: Error) => void = () => {};
  api.getAskPreview.mockReturnValue(
    new Promise((_resolve, reject) => {
      rejectPreview = reject;
    }),
  );
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  const ask = await screen.findByRole('button', { name: m.prepare_ask() });
  expect(ask).toBeDisabled();
  expect(
    screen.getByRole('status', { name: m.prepare_ask_loading() }),
  ).toBeVisible();
  await act(async () => rejectPreview(new Error('offline')));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    m.prepare_ask_preview_error(),
  );
  api.getAskPreview.mockResolvedValue({
    eligibleVolunteerCount: 1,
    shiftCount: 1,
    eventCount: 1,
    flaggedBlocks: [],
    rolesWithoutHolders: [],
  });
  await user.click(screen.getByRole('button', { name: m.schedules_retry() }));
  await waitFor(() => expect(ask).toBeEnabled());
  await user.click(ask);
  expect(await screen.findByRole('dialog')).toHaveTextContent(
    m.prepare_ask_counts({
      volunteers: '1 Voluntário',
      shifts: '1 Turno',
      events: '1 Evento',
    }),
  );
});

it.each([
  'en',
  'pt-BR',
] as const)('renders the singular Ask dialog through the %s catalog', async (locale) => {
  overwriteGetLocale(() => locale);
  const user = userEvent.setup();
  api.getAskPreview.mockResolvedValue({
    eligibleVolunteerCount: 1,
    shiftCount: 1,
    eventCount: 1,
    flaggedBlocks: [],
    rolesWithoutHolders: [],
  });
  renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}`,
    churchTimezone: 'America/Sao_Paulo',
  });
  const ask = await screen.findByRole('button', { name: m.prepare_ask() });
  await waitFor(() => expect(ask).toBeEnabled());
  await user.click(ask);
  const dialog = await screen.findByRole('dialog', { name: m.prepare_ask() });
  const volunteers = m.prepare_ask_volunteers_one();
  const shifts = m.prepare_ask_shifts_one();
  const events = m.prepare_ask_events_one();
  const counts = m.prepare_ask_counts({ volunteers, shifts, events });
  expect(dialog).toHaveTextContent(counts);
  expect(dialog).toHaveTextContent(m.prepare_ask_deadline_hint());
  expect(
    within(dialog).getByRole('button', { name: m.prepare_ask_deadline() }),
  ).toBeVisible();
  expect(
    within(dialog).getByRole('button', { name: m.prepare_ask_cancel() }),
  ).toBeVisible();
});

it('restores validated URL filters on entry and clears them without losing unrelated search state', async () => {
  const user = userEvent.setup();
  const { router } = renderRoute({
    initialPath: `/app/schedules/${MINISTRY_ID}/${CYCLE_ID}?q=Sunday&needsAttention=true&timeFrom=09%3A00&timeTo=invalid&from=home`,
    churchTimezone: 'America/Sao_Paulo',
  });
  await screen.findByTestId(
    `prepare-event-time-block-row-${BLOCK.eventTimeBlock.id}`,
  );
  // The list reads the filtered rows; the header, the whole Schedule.
  expect(api.getCycleParticipation.mock.calls).toEqual(
    expect.arrayContaining([
      [
        CYCLE_ID,
        {
          ministryId: MINISTRY_ID,
          day: undefined,
          q: 'Sunday',
          timeMode: 'starts',
          timeFrom: '09:00',
          timeTo: undefined,
          needsAttention: 'true',
        },
      ],
      [CYCLE_ID, { ministryId: MINISTRY_ID }],
    ]),
  );
  expect(api.getCycleParticipation).toHaveBeenCalledTimes(2);
  await user.click(
    screen.getByRole('button', {
      name: m.prepare_clear_filters(),
    }),
  );
  await waitFor(() =>
    expect(router.state.location.search).toEqual({ from: 'home' }),
  );
  expect(api.getCycleParticipation).toHaveBeenLastCalledWith(CYCLE_ID, {
    ministryId: MINISTRY_ID,
  });
});

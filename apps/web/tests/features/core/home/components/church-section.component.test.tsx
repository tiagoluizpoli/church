import { m } from '@church/i18n/messages';
import { parseInstant, resetClock, setTestClock } from '@lunalabs/time';
import { focusManager, QueryClient } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChurchSection } from '@/features/core/home/components/church-section';
import { CycleBand } from '@/features/scheduling/components/home/cycle-band';
import type {
  GetSetupProgress200,
  ListCycles200CyclesItem,
} from '@/infrastructure/api/churchAPI.schemas';
import { homeSectionQueryPrefix } from '@/shared/utils/home-query-keys';
import { renderWithProviders } from '@/tests/setup/render';

const api = vi.hoisted(() => ({
  getSetupProgress: vi.fn(),
  getCycleAnchors: vi.fn(),
  listSchedules: vi.fn(),
}));
vi.mock('@/utils/api-instances', () => ({ setupApi: api, adminApi: api }));

const CHURCH_ID = 'church-1';
const USER_ID = 'user-1';
const CHURCH_TIMEZONE = 'America/Sao_Paulo';
/** 23:00 on 2026-11-10 in São Paulo, already 2026-11-11 in UTC and Kolkata. */
const CHURCH_LATE_EVENING = '2026-11-11T02:00:00.000Z';

const NOTHING_SET_UP: GetSetupProgress200 = {
  churchId: CHURCH_ID,
  hasMinistry: false,
  hasMinistryWithSectorsAndRoles: false,
  hasInvitedLeader: false,
  hasEventTemplate: false,
  hasEverOpenedCycle: false,
  hasPaidModuleOn: false,
};

interface CycleInput {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  state: ListCycles200CyclesItem['state'];
}

function cycle(input: CycleInput): ListCycles200CyclesItem {
  return {
    ...input,
    churchId: CHURCH_ID,
    createdAt: '2026-10-01T00:00:00.000Z',
    updatedAt: '2026-10-01T00:00:00.000Z',
    eventCount: 0,
  };
}

const NOVEMBER_OPEN = cycle({
  id: 'november',
  name: 'November',
  startDate: '2026-11-01',
  endDate: '2026-11-30',
  state: 'open',
});
const DECEMBER_DRAFT = cycle({
  id: 'december',
  name: 'December',
  startDate: '2026-12-01',
  endDate: '2026-12-31',
  state: 'draft',
});

const NO_SCHEDULES = {
  schedules: [],
  counts: {
    ['to_prepare']: 0,
    asking: 0,
    assigning: 0,
    published: 0,
    ['not_serving']: 0,
  },
};

function givenProgress(progress: Partial<GetSetupProgress200>) {
  api.getSetupProgress.mockResolvedValue({ ...NOTHING_SET_UP, ...progress });
}

interface AnchorsInput {
  current?: ListCycles200CyclesItem;
  next?: ListCycles200CyclesItem;
}

/** The server picks both anchors; the card renders them as given. */
function givenAnchors({ current, next }: AnchorsInput = {}) {
  api.getCycleAnchors.mockResolvedValue({
    current: current ?? null,
    next: next ?? null,
  });
}

function renderSection(includeCycles = false) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const root = createRootRoute({
    component: () => (
      <>
        <ChurchSection churchId={CHURCH_ID} userId={USER_ID} />
        {includeCycles ? (
          <CycleBand
            churchId={CHURCH_ID}
            userId={USER_ID}
            scope="admin:"
            showCycles
          />
        ) : null}
      </>
    ),
  });
  const cycles = createRoute({
    getParentRoute: () => root,
    path: '/app/cycles',
  });
  const cycleDetail = createRoute({
    getParentRoute: () => root,
    path: '/app/cycles/$cycleId',
  });
  const schedules = createRoute({
    getParentRoute: () => root,
    path: '/app/schedules',
  });
  const router = createRouter({
    routeTree: root.addChildren([cycles, cycleDetail, schedules]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  renderWithProviders(<RouterProvider router={router} />, {
    churchTimezone: CHURCH_TIMEZONE,
    queryClient,
  });
  return { queryClient };
}

const checklist = () =>
  screen.queryByRole('heading', { name: m.home_setup_title() });
const nextCycle = () =>
  screen.queryByRole('heading', { name: m.home_next_cycle_title() });
const planCycle = () =>
  screen.queryByRole('link', { name: m.home_next_cycle_plan() });

async function stepFor(label: string) {
  const link = await screen.findByRole('link', {
    name: `${label} ${m.home_opens_new_tab()}`,
  });
  const item = link.closest('li');
  if (!item) throw new Error(`No checklist item for ${label}`);
  return { link, item };
}

beforeEach(() => {
  vi.resetAllMocks();
  api.listSchedules.mockResolvedValue(NO_SCHEDULES);
  setTestClock({ instant: parseInstant({ value: CHURCH_LATE_EVENING }) });
});

afterEach(() => {
  resetClock();
});

describe('ChurchSection setup checklist', () => {
  it('ticks each step from the read, independently', async () => {
    givenProgress({
      hasMinistry: true,
      hasInvitedLeader: true,
      hasPaidModuleOn: true,
    });
    renderSection();

    const ticks = [
      [m.home_setup_ministry(), m.home_setup_done()],
      [m.home_setup_sectors_roles(), m.home_setup_to_do()],
      [m.home_setup_leader(), m.home_setup_done()],
      [m.home_setup_template(), m.home_setup_to_do()],
      [m.home_setup_module(), m.home_setup_done()],
      [m.home_setup_cycle(), m.home_setup_to_do()],
    ];
    for (const [label, status] of ticks) {
      const { item } = await stepFor(label);
      expect(within(item).getByText(status)).toBeInTheDocument();
    }
  });

  it('opens each step on its owning page in a new tab', async () => {
    givenProgress({});
    renderSection();

    const targets = [
      [m.home_setup_ministry(), '/app/ministries'],
      [m.home_setup_sectors_roles(), '/app/ministries'],
      [m.home_setup_leader(), '/app/people/invitations'],
      [m.home_setup_template(), '/app/event-templates'],
      [m.home_setup_module(), '/app/modules'],
      [m.home_setup_cycle(), '/app/cycles'],
    ];
    for (const [label, href] of targets) {
      const { link } = await stepFor(label);
      expect(link).toHaveAttribute('href', href);
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
  });

  it('refreshes progress when Home regains focus', async () => {
    givenProgress({});
    renderSection();
    const before = await stepFor(m.home_setup_template());
    expect(within(before.item).getByText(m.home_setup_to_do())).toBeVisible();

    givenProgress({ hasEventTemplate: true });
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });

    const after = await stepFor(m.home_setup_template());
    expect(
      await within(after.item).findByText(m.home_setup_done()),
    ).toBeInTheDocument();
    act(() => focusManager.setFocused(undefined));
  });

  it('shows loading, never a checklist or Plan a cycle, while progress loads', async () => {
    api.getSetupProgress.mockReturnValue(new Promise(() => {}));
    renderSection();

    expect(
      await screen.findByRole('status', { name: m.home_setup_loading() }),
    ).toBeVisible();
    expect(checklist()).not.toBeInTheDocument();
    expect(planCycle()).not.toBeInTheDocument();
  });

  it('shows a retryable error, never an empty or completed setup, when the read fails', async () => {
    api.getSetupProgress.mockRejectedValueOnce(new Error('down'));
    renderSection();

    expect(await screen.findByText(m.home_setup_load_error())).toBeVisible();
    expect(checklist()).not.toBeInTheDocument();
    expect(nextCycle()).not.toBeInTheDocument();
    expect(planCycle()).not.toBeInTheDocument();

    givenProgress({ hasMinistry: true });
    await userEvent.click(screen.getByRole('button', { name: m.home_retry() }));

    expect(await screen.findByText(m.home_setup_title())).toBeVisible();
    expect(
      screen.queryByText(m.home_setup_load_error()),
    ).not.toBeInTheDocument();
  });

  it('keeps every read under the Church section key Home clears on capacity loss and Church switch', async () => {
    givenProgress({ hasEverOpenedCycle: true });
    givenAnchors();
    const { queryClient } = renderSection(true);
    await screen.findAllByText(m.home_next_cycle_none());

    const cached = queryClient
      .getQueryCache()
      .findAll({ queryKey: homeSectionQueryPrefix({ section: 'church' }) });
    expect(cached).toHaveLength(2);
    for (const query of cached) {
      expect(query.queryKey).toEqual(
        expect.arrayContaining([CHURCH_ID, USER_ID]),
      );
    }
  });
});

describe('Cycle band timeline', () => {
  it('replaces the checklist for good once any Cycle was opened, even if none is upcoming', async () => {
    givenProgress({ hasEverOpenedCycle: true });
    givenAnchors();
    renderSection(true);

    expect(await screen.findByText(m.home_next_cycle_none())).toBeVisible();
    expect(checklist()).not.toBeInTheDocument();
    expect(planCycle()).toHaveAttribute('href', '/app/cycles');
  });

  it('links the latest draft and says it is still a draft', async () => {
    givenProgress({ hasEverOpenedCycle: true });
    givenAnchors({ next: DECEMBER_DRAFT });
    renderSection(true);

    expect(
      await screen.findByText(
        m.home_next_cycle_draft({ cycleName: 'December' }),
      ),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'December' })).toHaveAttribute(
      'href',
      '/app/cycles/december',
    );
  });

  it('shows the running Open Cycle as a timeline from its first to its last day', async () => {
    givenProgress({ hasEverOpenedCycle: true });
    givenAnchors({ current: NOVEMBER_OPEN });
    renderSection(true);

    expect(
      await screen.findByRole('link', { name: 'November' }),
    ).toHaveAttribute('href', '/app/cycles/november');
    expect(
      screen.getByText(
        m.home_cycle_range({
          cycleName: 'November',
          start: '01/11/2026',
          end: '30/11/2026',
        }),
      ),
    ).toBeVisible();
    expect(
      screen.getByText(m.home_cycle_progress({ day: 10, total: 30 })),
    ).toBeVisible();
    expect(planCycle()).toHaveAttribute('href', '/app/cycles');
  });

  it('shows a draft next Cycle beside the current Open one', async () => {
    givenProgress({ hasEverOpenedCycle: true });
    givenAnchors({ current: NOVEMBER_OPEN, next: DECEMBER_DRAFT });
    renderSection(true);

    expect(
      await screen.findByText(
        m.home_next_cycle_draft({ cycleName: 'December' }),
      ),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'November' })).toBeVisible();
  });

  it('links the current and nearest upcoming open cycles separately', async () => {
    givenProgress({ hasEverOpenedCycle: true });
    givenAnchors({
      current: NOVEMBER_OPEN,
      next: { ...DECEMBER_DRAFT, state: 'open' },
    });
    renderSection(true);
    expect(
      await screen.findByRole('link', { name: 'November' }),
    ).toHaveAttribute('href', '/app/cycles/november');
    expect(screen.getByRole('link', { name: 'December' })).toHaveAttribute(
      'href',
      '/app/cycles/december',
    );
    expect(
      screen.getByText(m.home_cycle_starts({ date: '01/12/2026' })),
    ).toBeVisible();
  });

  it('shows a retryable error, never Plan a cycle, when the Cycle read fails', async () => {
    givenProgress({ hasEverOpenedCycle: true });
    api.getCycleAnchors.mockRejectedValueOnce(new Error('down'));
    renderSection(true);

    expect(
      await screen.findByText(m.home_next_cycle_load_error()),
    ).toBeVisible();
    expect(planCycle()).not.toBeInTheDocument();

    givenAnchors({ current: NOVEMBER_OPEN });
    await userEvent.click(screen.getByRole('button', { name: m.home_retry() }));

    expect(
      await screen.findByRole('link', { name: 'November' }),
    ).toHaveAttribute('href', '/app/cycles/november');
  });

  it('renders in pt-BR from the catalog', async () => {
    givenProgress({ hasEverOpenedCycle: true });
    givenAnchors();
    renderSection(true);

    await screen.findAllByText(m.home_next_cycle_none());
    expect(m.home_next_cycle_plan({}, { locale: 'pt-BR' })).toBe(
      'Planejar um ciclo',
    );
    expect(m.home_setup_cycle({}, { locale: 'pt-BR' })).toBe(
      'Planeje e abra um ciclo',
    );
  });
});

describe('arriving at the setup steps by their address (#2038)', () => {
  const scrollIntoView = vi.fn();
  /** Home's content above the steps changed size. */
  const homeGrows = () => {
    for (const changed of watching) changed();
  };
  const watching = new Set<() => void>();

  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly changed: () => void) {}
        observe() {
          watching.add(this.changed);
        }
        unobserve() {}
        disconnect() {
          watching.delete(this.changed);
        }
      },
    );
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    Element.prototype.scrollIntoView = scrollIntoView;
    watching.clear();
    givenProgress({});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState(null, '', '/');
  });

  const title = () =>
    screen.findByRole('heading', { name: m.home_setup_section() });

  it('puts the focus on the steps and stays on them until the person moves', async () => {
    window.history.replaceState(null, '', '#home-setup');
    renderSection();
    const heading = await title();
    await waitFor(() => expect(heading).toHaveFocus());
    scrollIntoView.mockClear();

    homeGrows();
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.contexts[0]).toBe(heading.closest('section'));

    fireEvent.wheel(window);
    homeGrows();
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it('does not move for someone who prefers reduced motion', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    window.history.replaceState(null, '', '#home-setup');
    renderSection();
    const heading = await title();
    await waitFor(() => expect(heading).toHaveFocus());
    scrollIntoView.mockClear();

    homeGrows();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it('leaves Home alone without that address', async () => {
    renderSection();
    const heading = await title();

    homeGrows();
    expect(heading).not.toHaveFocus();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});

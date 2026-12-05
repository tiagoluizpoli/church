import { m } from '@church/i18n/messages';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '@/components/app-shell';
import { useCycleEventBreadcrumbs } from '@/features/scheduling/hooks/use-cycle-event-breadcrumbs';
import { AvailabilityDetailPage } from '@/features/volunteers/components/availability-detail-page';
import { useAvailabilityCheckBreadcrumb } from '@/features/volunteers/hooks/use-availability-check-breadcrumb';
import { CallerCapabilitiesScopeProvider } from '@/shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { activeChurchApiMock } from '@/tests/setup/active-church';
import { renderWithProviders } from '@/tests/setup/render';

const parked = vi.hoisted(() => ({ on: true }));

vi.mock('@church/app-config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@church/app-config')>();
  const allOn = actual.withAllParkedOn(actual.appConfig);
  return {
    ...actual,
    appConfig: {
      ...actual.appConfig,
      get parked() {
        return parked.on ? allOn.parked : actual.appConfig.parked;
      },
    },
  };
});

let mockPathname = '/app/dashboard';
let mockHref = '/app/dashboard';
const mockNavigate = vi.fn();

// Mirrors the router's own active matching: a Link on its path (or below it,
// unless exact) gets aria-current="page" spread last, overriding the caller's.
function isRouterActive(to: string, exact?: boolean): boolean {
  return exact
    ? mockPathname === to
    : mockPathname === to || mockPathname.startsWith(`${to}/`);
}

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    children,
    to,
    activeOptions,
    ...props
  }: {
    children: ReactNode;
    to: string;
    activeOptions?: { exact?: boolean };
  }) => (
    <a
      href={to}
      {...props}
      {...(isRouterActive(to, activeOptions?.exact) && {
        'aria-current': 'page',
      })}
    >
      {children}
    </a>
  ),
  useLocation: () => ({ pathname: mockPathname, href: mockHref }),
  useNavigate: () => mockNavigate,
  useParams: () => mockParams,
}));

const reloadInto = vi.hoisted(() => vi.fn());
vi.mock('@/shared/utils/reload-into', () => ({ reloadInto }));

vi.mock('@/shared/hooks/use-caller-capabilities', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@/shared/hooks/use-caller-capabilities')
  >()),
  useCallerCapabilities: vi.fn(),
}));

vi.mock('@/utils/api-instances', async () => {
  const { activeChurchApiMock } = await import('@/tests/setup/active-church');
  return {
    activeChurchApi: activeChurchApiMock,
    adminApi: { getCycle: (...args: unknown[]) => mockGetCycle(...args) },
    volunteerApi: {
      getAvailabilityCheck: (...args: unknown[]) => mockGetCheck(...args),
    },
  };
});

const mockGetCycle = vi.fn();
const mockGetCheck = vi.fn();
let mockParams: Record<string, string> = {};

const mockedUseCallerCapabilities = vi.mocked(useCallerCapabilities);

// CommandPalette (rendered but closed by default) probes viewport width on
// mount; jsdom has no real matchMedia implementation.
window.matchMedia =
  window.matchMedia ??
  ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));

function church(churchId: string, name: string, logoUrl: string | null = null) {
  return {
    churchId,
    name,
    logoUrl,
    accentColor: null,
    timezone: 'UTC',
    accessLevel: 'church_admin',
    availableAreas: ['dashboard'],
    lastOpenedAt: null,
  };
}

const CHURCH_A = church('church-1', 'Igreja Esperança');
const CHURCH_B = church('church-2', 'Igreja Graça');

function asChurches(...churches: ReturnType<typeof church>[]) {
  activeChurchApiMock.listActiveChurchOptions.mockResolvedValue({ churches });
}

function renderShell() {
  return renderWithProviders(
    <CallerCapabilitiesScopeProvider churchId="church-1" userId="user-1">
      <AppShell notificationBell={<span data-testid="bell-slot" />}>
        content
      </AppShell>
    </CallerCapabilitiesScopeProvider>,
  );
}

beforeEach(() => {
  asChurches(CHURCH_A);
});

function navLabels(landmark: HTMLElement): (string | undefined)[] {
  return within(landmark)
    .getAllByRole('link')
    .map((link) => link.textContent?.trim());
}

async function findDrawerNav(): Promise<HTMLElement> {
  const drawer = await screen.findByTestId('mobile-drawer-content');
  return within(drawer).getByRole('navigation');
}

interface PersonaInput {
  isChurchAdmin?: boolean;
  leadsMinistries?: boolean;
  hasVolunteerMembership?: boolean;
  isResolving?: boolean;
}

function asPersona({
  isChurchAdmin = false,
  leadsMinistries = false,
  hasVolunteerMembership = false,
  isResolving = false,
}: PersonaInput = {}) {
  mockedUseCallerCapabilities.mockReturnValue({
    isChurchAdmin,
    leadsMinistries,
    hasVolunteerMembership,
    ledMinistryIds: [],
    isResolving,
    isError: false,
    retry: vi.fn(),
  });
}

const HOME = m.nav_home();
const SERVING = [m.nav_my_schedule(), m.nav_availability()];
const SCHEDULES = [m.nav_schedules()];
const CHURCH_LEADER = [m.nav_ministries(), m.nav_people()];
const CHURCH_ADMIN = [...CHURCH_LEADER, m.nav_church_identity()];
const ADMIN_SCHEDULING = [
  m.nav_schedules(),
  m.nav_cycles(),
  m.nav_event_templates(),
];
const HEADINGS = [
  m.nav_group_serving(),
  m.nav_group_scheduling(),
  m.nav_group_church(),
];

// h-12 = 12 * 4px = 48px against this repo's unmodified default Tailwind
// spacing scale, at or above the 44px touch-target minimum.
const TOUCH_TARGET_HEIGHT_CLASS = /\bh-12\b/;

const PERSONAS: {
  name: string;
  persona: PersonaInput;
  labels: string[];
  headings: string[];
}[] = [
  { name: 'plain member', persona: {}, labels: [HOME], headings: [] },
  {
    name: 'Volunteer',
    persona: { hasVolunteerMembership: true },
    labels: [HOME, ...SERVING],
    headings: [m.nav_group_serving()],
  },
  {
    name: 'leader only',
    persona: { leadsMinistries: true },
    labels: [HOME, ...SCHEDULES, ...CHURCH_LEADER],
    headings: [m.nav_group_scheduling(), m.nav_group_church()],
  },
  {
    name: 'leader who serves',
    persona: { leadsMinistries: true, hasVolunteerMembership: true },
    labels: [HOME, ...SERVING, ...SCHEDULES, ...CHURCH_LEADER],
    headings: HEADINGS,
  },
  {
    name: 'admin who does not serve',
    persona: { isChurchAdmin: true },
    labels: [HOME, ...ADMIN_SCHEDULING, ...CHURCH_ADMIN],
    headings: [m.nav_group_scheduling(), m.nav_group_church()],
  },
  {
    name: 'admin who serves',
    persona: { isChurchAdmin: true, hasVolunteerMembership: true },
    labels: [HOME, ...SERVING, ...ADMIN_SCHEDULING, ...CHURCH_ADMIN],
    headings: HEADINGS,
  },
];

describe('AppShell flat nav per persona (F7)', () => {
  afterEach(() => {
    vi.clearAllMocks();
    mockPathname = '/app/dashboard';
    mockHref = '/app/dashboard';
  });

  it.each(
    PERSONAS,
  )('shows the right entries and headings for $name, same in sidebar and drawer', async ({
    persona,
    labels,
    headings,
  }) => {
    asPersona(persona);

    renderShell();

    const sidebar = screen.getByTestId('sidebar');
    expect(navLabels(sidebar)).toEqual(labels);
    for (const heading of HEADINGS) {
      expect(within(sidebar).queryByText(heading) !== null).toBe(
        headings.includes(heading),
      );
    }

    await userEvent.setup().click(screen.getByTestId('mobile-drawer-trigger'));
    expect(navLabels(await findDrawerNav())).toEqual(labels);
  });

  it.each([
    ['loading', { isResolving: true }],
    ['error', {}],
  ])('shows only Home while capabilities are %s', (_state, persona) => {
    asPersona(persona);

    renderShell();

    expect(navLabels(screen.getByTestId('sidebar'))).toEqual([HOME]);
  });

  it('links Identidade da igreja to /app/church-identity with the church icon', () => {
    asPersona({ isChurchAdmin: true });

    renderShell();

    expect(m.nav_church_identity({}, { locale: 'pt-BR' })).toBe(
      'Identidade da igreja',
    );
    expect(m.nav_church_identity({}, { locale: 'en' })).toBe('Church identity');
    const entry = within(screen.getByTestId('sidebar')).getByRole('link', {
      name: m.nav_church_identity(),
    });
    expect(entry).toHaveAttribute('href', '/app/church-identity');
    expect(entry.querySelector('svg.lucide-church')).not.toBeNull();
    expect(entry.querySelector('svg.lucide-settings')).toBeNull();
  });

  it('reads Início › Identidade da igreja on the Church Identity page', () => {
    asPersona({ isChurchAdmin: true });
    mockPathname = '/app/church-identity';

    renderShell();

    const breadcrumbs = screen.getByTestId('breadcrumbs');
    expect(within(breadcrumbs).getByText(HOME)).toBeVisible();
    expect(
      within(breadcrumbs).getByText(m.nav_church_identity()),
    ).toBeVisible();
  });

  it('renders the supplied notification bell slot', () => {
    asPersona();

    renderShell();

    expect(screen.getAllByTestId('bell-slot').length).toBeGreaterThan(0);
  });

  it("shows the Active Church's logo with its name in the desktop and mobile headers", async () => {
    asChurches(
      church('church-1', 'Igreja Esperança', 'https://files.test/a.png'),
    );
    renderShell();

    const mobile = screen.getByTestId('mobile-top-header');
    expect(
      await within(mobile).findByRole('img', { name: 'Igreja Esperança' }),
    ).toHaveAttribute('src', 'https://files.test/a.png');
    expect(
      screen
        .getAllByRole('img', { name: 'Igreja Esperança' })
        .map((logo) => logo.getAttribute('src')),
    ).toEqual(['https://files.test/a.png', 'https://files.test/a.png']);
  });

  it("shows the Church's initials, not a logo image, when the Active Church has no logo", async () => {
    renderShell();

    await screen.findAllByText('Igreja Esperança');
    const tiles = screen.getAllByTestId('church-logo-tile');
    expect(tiles.length).toBeGreaterThanOrEqual(2);
    for (const tile of tiles) {
      expect(tile.querySelector('img')).toBeNull();
      expect(tile).toHaveTextContent('IE');
    }
  });

  it('has no mobile bottom bar', () => {
    asPersona();

    renderShell();

    expect(screen.queryByTestId('mobile-bottom-nav')).not.toBeInTheDocument();
  });

  it('marks the entry active on a nested path, in sidebar and drawer', async () => {
    asPersona({ isChurchAdmin: true });
    mockPathname = '/app/cycles/cycle-1/edit';

    renderShell();

    const current = (nav: HTMLElement) =>
      within(nav)
        .getAllByRole('link')
        .filter((link) => link.getAttribute('aria-current') === 'page')
        .map((link) => link.textContent?.trim());
    expect(current(screen.getByTestId('sidebar'))).toEqual([m.nav_cycles()]);

    await userEvent.setup().click(screen.getByTestId('mobile-drawer-trigger'));
    expect(current(await findDrawerNav())).toEqual([m.nav_cycles()]);
  });

  describe.each([
    {
      page: 'a Schedule',
      path: '/app/schedules/ministry-1/cycle-1/assign',
      owner: m.nav_schedules(),
    },
    {
      page: 'a Ministry',
      path: '/app/ministries/ministry-1/members',
      owner: m.nav_ministries(),
    },
    { page: 'a person', path: '/app/people/member-1', owner: m.nav_people() },
  ])('on $page page', ({ path, owner }) => {
    const current = (nav: HTMLElement) =>
      within(nav)
        .getAllByRole('link')
        .filter((link) => link.getAttribute('aria-current') === 'page')
        .map((link) => link.getAttribute('aria-label') ?? link.textContent);

    beforeEach(() => {
      asPersona({ isChurchAdmin: true, hasVolunteerMembership: true });
      mockPathname = path;
      mockHref = path;
    });

    it('marks only its owning entry current in the sidebar, not Início', () => {
      renderShell();

      expect(current(screen.getByTestId('sidebar'))).toEqual([owner]);
    });

    it('marks only its owning entry current in the collapsed rail', async () => {
      renderShell();
      await userEvent.setup().click(screen.getByTestId('sidebar-toggle'));

      expect(current(screen.getByTestId('sidebar'))).toEqual([owner]);
    });

    it('marks only its owning entry current in the drawer', async () => {
      renderShell();
      await userEvent
        .setup()
        .click(screen.getByTestId('mobile-drawer-trigger'));

      expect(current(await findDrawerNav())).toEqual([owner]);
    });

    it('names the owning entry in the phone header subtitle', () => {
      renderShell();

      expect(
        within(screen.getByTestId('mobile-top-header')).getByText(owner),
      ).toBeInTheDocument();
    });
  });

  it.each([
    '/app/my-schedule',
    '/app/schedules/ministry-1/cycle-1',
    '/app/people/invitations',
  ])('never marks Início current on %s', (path) => {
    asPersona({ isChurchAdmin: true, hasVolunteerMembership: true });
    mockPathname = path;

    renderShell();

    expect(
      within(screen.getByTestId('sidebar')).getByRole('link', { name: HOME }),
    ).not.toHaveAttribute('aria-current');
  });

  it('has no Convites entry and keeps Pessoas active on its Convites tab', () => {
    asPersona({ isChurchAdmin: true });
    mockPathname = '/app/people/invitations';

    renderShell();

    const sidebar = screen.getByTestId('sidebar');
    expect(
      within(sidebar).queryByRole('link', { name: m.nav_invitations() }),
    ).not.toBeInTheDocument();
    expect(
      within(sidebar).getByRole('link', { name: m.nav_people() }),
    ).toHaveAttribute('aria-current', 'page');
  });

  it('marks Home active on /', () => {
    asPersona();
    mockPathname = '/app';

    renderShell();

    expect(
      within(screen.getByTestId('sidebar')).getByRole('link', { name: HOME }),
    ).toHaveAttribute('aria-current', 'page');
  });

  it('targets Home at / and never shows a Dashboard entry', () => {
    asPersona();
    mockPathname = '/app';
    mockHref = '/app';

    renderShell();

    expect(
      within(screen.getByTestId('sidebar')).getByRole('link', { name: HOME }),
    ).toHaveAttribute('href', '/app');
    expect(screen.queryByText('Dashboard')).not.toBeInTheDocument();
  });

  it('keeps translated accessible names on icon-only entries when collapsed, with headings hidden', async () => {
    asPersona({ isChurchAdmin: true, hasVolunteerMembership: true });

    renderShell();
    await userEvent.setup().click(screen.getByTestId('sidebar-toggle'));

    const sidebar = screen.getByTestId('sidebar');
    for (const heading of HEADINGS) {
      expect(within(sidebar).queryByText(heading)).not.toBeInTheDocument();
    }
    expect(
      within(sidebar).getByRole('link', { name: m.nav_cycles() }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: m.nav_expand_sidebar() }),
    ).toBeInTheDocument();
  });

  it('sizes drawer links at or above the 44px touch-target minimum', async () => {
    asPersona({ isChurchAdmin: true });

    renderShell();
    await userEvent.setup().click(screen.getByTestId('mobile-drawer-trigger'));

    for (const link of within(await findDrawerNav()).getAllByRole('link')) {
      expect(link.className).toMatch(TOUCH_TARGET_HEIGHT_CLASS);
    }
  });

  it('names the menu button in pt-BR', () => {
    asPersona();

    renderShell();

    expect(
      screen.getByRole('button', { name: m.nav_open_menu() }),
    ).toBeInTheDocument();
  });

  it('follows the direct Availability URL with the loaded Ministry and Cycle names', async () => {
    asPersona({ hasVolunteerMembership: true });
    mockPathname = '/app/availability/check-1';
    mockParams = { checkId: 'check-1' };
    mockGetCheck.mockResolvedValue({
      id: 'check-1',
      ministryName: 'Kids',
      cycleName: 'Outubro 2026',
      ministryId: 'kids',
      cycleId: 'october',
      state: 'pending',
      answerBy: null,
      readOnly: false,
      shifts: [],
    });
    function CheckPageWithShell() {
      const checkBreadcrumb = useAvailabilityCheckBreadcrumb();
      return (
        <AppShell
          notificationBell={null}
          breadcrumbOverrides={checkBreadcrumb ? [checkBreadcrumb] : []}
        >
          <AvailabilityDetailPage checkId="check-1" onAnswered={vi.fn()} />
        </AppShell>
      );
    }
    renderWithProviders(<CheckPageWithShell />);
    const crumbs = within(screen.getByTestId('breadcrumbs'));
    expect(await crumbs.findByText('Kids · Outubro 2026')).toBeVisible();
    expect(crumbs.getByText(HOME)).toBeVisible();
    expect(
      crumbs.getByRole('link', { name: m.nav_availability() }),
    ).toHaveAttribute('href', '/app/availability');
  });

  it('shows a caller-supplied breadcrumb override in place of the raw id segment', () => {
    asPersona({ isChurchAdmin: true });
    mockPathname = '/app/cycles/cycle-1';

    renderWithProviders(
      <AppShell
        notificationBell={null}
        breadcrumbOverrides={[{ segment: 'cycle-1', label: 'August 2026' }]}
      >
        content
      </AppShell>,
    );

    const breadcrumbs = screen.getByTestId('breadcrumbs');
    expect(within(breadcrumbs).getByText(HOME)).toBeVisible();
    expect(within(breadcrumbs).getByText(m.nav_cycles())).toBeVisible();
    expect(within(breadcrumbs).getByText('August 2026')).toBeVisible();
  });

  it("reads Home › Cycles › name › New Event on a Cycle's nested New Event page", () => {
    asPersona({ isChurchAdmin: true });
    mockPathname = '/app/cycles/cycle-1/events/new';

    function NewEventShell() {
      const overrides = [
        { segment: 'cycle-1', label: 'October' },
        ...useCycleEventBreadcrumbs(),
      ];
      return (
        <AppShell notificationBell={null} breadcrumbOverrides={overrides}>
          content
        </AppShell>
      );
    }
    renderWithProviders(<NewEventShell />);

    const crumbs = within(screen.getByTestId('breadcrumbs'))
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(crumbs).toEqual([
      HOME,
      m.nav_cycles(),
      'October',
      m.breadcrumb_new_event(),
    ]);
  });

  it("reads Home › Cycles › name › Event name on a Cycle's nested Event page", async () => {
    asPersona({ isChurchAdmin: true });
    mockPathname = '/app/cycles/cycle-1/events/event-1';
    mockParams = { cycleId: 'cycle-1', eventId: 'event-1' };
    mockGetCycle.mockResolvedValue({
      cycle: { id: 'cycle-1', name: 'October' },
      events: [{ event: { id: 'event-1', title: 'Youth retreat' } }],
    });

    function EventShell() {
      const overrides = [
        { segment: 'cycle-1', label: 'October' },
        ...useCycleEventBreadcrumbs(),
      ];
      return (
        <AppShell notificationBell={null} breadcrumbOverrides={overrides}>
          content
        </AppShell>
      );
    }
    renderWithProviders(<EventShell />);

    const breadcrumbs = screen.getByTestId('breadcrumbs');
    expect(await within(breadcrumbs).findByText('Youth retreat')).toBeVisible();
    expect(
      within(breadcrumbs)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([HOME, m.nav_cycles(), 'October', 'Youth retreat']);
    mockParams = {};
  });

  it.each([
    ['operational', () => m.ministry_tab_structure()],
    ['members', () => m.ministry_tab_members()],
    ['usual-setup', () => m.ministry_tab_usual_setup()],
    ['event-groups', () => m.ministry_tab_event_groups()],
    ['settings', () => m.ministry_tab_settings()],
  ])('reads Home › Ministries › name › tab on the Ministry %s tab', (tab, label) => {
    asPersona({ isChurchAdmin: true });
    const ministryId = '33333333-3333-4333-8333-333333333331';
    mockPathname = `/app/ministries/${ministryId}/${tab}`;

    renderWithProviders(
      <AppShell
        notificationBell={null}
        breadcrumbOverrides={[{ segment: ministryId, label: 'Worship' }]}
      >
        content
      </AppShell>,
    );

    const breadcrumbs = screen.getByTestId('breadcrumbs');
    expect(
      within(breadcrumbs)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([HOME, m.nav_ministries(), 'Worship', label()]);
  });

  it('reads Home › Ministries › name › Usual setup › block on a nested Usual setup page', () => {
    asPersona({ leadsMinistries: true });
    const ministryId = '33333333-3333-4333-8333-333333333331';
    const blockId = '55555555-5555-4555-8555-555555555551';
    mockPathname = `/app/ministries/${ministryId}/usual-setup/${blockId}`;

    renderWithProviders(
      <AppShell
        notificationBell={null}
        breadcrumbOverrides={[
          { segment: ministryId, label: 'Worship' },
          { segment: blockId, label: 'Sunday · Welcome' },
        ]}
      >
        content
      </AppShell>,
    );

    const breadcrumbs = screen.getByTestId('breadcrumbs');
    expect(
      within(breadcrumbs)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      HOME,
      m.nav_ministries(),
      'Worship',
      m.ministry_tab_usual_setup(),
      'Sunday · Welcome',
    ]);
  });

  it.each([
    { screenPath: '/assign', screenLabel: m.breadcrumb_assign() },
    { screenPath: '', screenLabel: m.schedule_switch_prepare() },
  ])('names the Schedule and its screen ($screenLabel) as text, leaving navigation to the screen switch', ({
    screenPath,
    screenLabel,
  }) => {
    asPersona({ leadsMinistries: true });
    const ministryId = '33333333-3333-4333-8333-333333333331';
    const cycleId = '44444444-4444-4444-8444-444444444441';
    mockPathname = `/app/schedules/${ministryId}/${cycleId}${screenPath}`;
    renderWithProviders(
      <AppShell
        notificationBell={null}
        breadcrumbOverrides={[
          { segment: ministryId, label: 'Kids' },
          { segment: cycleId, label: 'Outubro 2026' },
        ]}
      >
        content
      </AppShell>,
    );
    const breadcrumbs = screen.getByTestId('breadcrumbs');
    expect(
      within(breadcrumbs)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([HOME, m.nav_schedules(), 'Kids · Outubro 2026', screenLabel]);
    // BreadcrumbPage carries role="link" (aria-disabled); only anchors navigate.
    expect(
      [...breadcrumbs.querySelectorAll('a[href]')].map(
        (link) => link.textContent,
      ),
    ).toEqual([HOME, m.nav_schedules()]);
    expect(within(breadcrumbs).getByText(screenLabel)).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('hides an opaque id segment from breadcrumbs when no override is supplied', () => {
    asPersona({ isChurchAdmin: true });
    mockPathname = '/app/cycles/cycle-1';

    renderShell();

    const breadcrumbs = screen.getByTestId('breadcrumbs');
    expect(within(breadcrumbs).getByText(m.nav_cycles())).toBeVisible();
    expect(within(breadcrumbs).queryByText('cycle-1')).not.toBeInTheDocument();
  });
});

describe('AppShell desktop sidebar collapse', () => {
  afterEach(() => {
    vi.clearAllMocks();
    mockPathname = '/app/dashboard';
    mockHref = '/app/dashboard';
  });

  it('flips the toggle label and collapsed markup on each click, round-tripping back to expanded', async () => {
    asPersona();

    renderShell();
    const user = userEvent.setup();
    const toggle = screen.getByTestId('sidebar-toggle');
    const sidebar = screen.getByTestId('sidebar');

    expect(screen.getByRole('button', { name: m.nav_collapse_sidebar() })).toBe(
      toggle,
    );
    expect(await within(sidebar).findByText(CHURCH_A.name)).toBeVisible();

    await user.click(toggle);

    expect(screen.getByRole('button', { name: m.nav_expand_sidebar() })).toBe(
      toggle,
    );
    expect(within(sidebar).queryByText(CHURCH_A.name)).not.toBeInTheDocument();

    await user.click(toggle);

    expect(screen.getByRole('button', { name: m.nav_collapse_sidebar() })).toBe(
      toggle,
    );
    expect(await within(sidebar).findByText(CHURCH_A.name)).toBeVisible();
  });
});

describe('AppShell responsive visibility contract', () => {
  it('hides the desktop sidebar and shows the mobile header below md, and the reverse above it', () => {
    asPersona();

    renderShell();

    expect(screen.getByTestId('sidebar').className).toContain('md:flex');
    expect(screen.getByTestId('sidebar').className).toContain('hidden');
    expect(screen.getByTestId('mobile-top-header').className).toContain(
      'md:hidden',
    );
  });
});

describe('AppShell command palette shortcut (#219, right-sized from search.spec.ts)', () => {
  afterEach(() => {
    parked.on = true;
    vi.clearAllMocks();
    mockPathname = '/app/dashboard';
    mockHref = '/app/dashboard';
  });

  it('opens the command palette on Ctrl+K and closes it on a second press', async () => {
    asPersona();

    renderShell();

    expect(screen.queryByTestId('command-palette')).not.toBeInTheDocument();

    await userEvent.keyboard('{Control>}k{/Control}');
    expect(await screen.findByTestId('command-palette')).toBeVisible();

    await userEvent.keyboard('{Control>}k{/Control}');
    expect(screen.queryByTestId('command-palette')).not.toBeInTheDocument();
  });

  it('shows no Search button and ignores Ctrl+K while the palette is parked', async () => {
    parked.on = false;
    asPersona();

    renderShell();

    expect(screen.queryByRole('button', { name: 'Search' })).toBeNull();
    const event = new KeyboardEvent('keydown', {
      key: 'k',
      ctrlKey: true,
      cancelable: true,
    });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(screen.queryByTestId('command-palette')).not.toBeInTheDocument();
  });
});

describe('AppShell church switcher menu', () => {
  afterEach(() => {
    vi.clearAllMocks();
    mockPathname = '/app/dashboard';
    mockHref = '/app/dashboard';
  });

  async function openSidebarMenu() {
    const user = userEvent.setup();
    await user.click(
      await within(screen.getByTestId('sidebar')).findByRole('button', {
        name: new RegExp(m.nav_switch_church()),
      }),
    );
    return { user, menu: await screen.findByRole('menu') };
  }

  it('lists every Church in the menu with the current one marked', async () => {
    asPersona();
    asChurches(CHURCH_A, CHURCH_B);
    renderShell();

    const { menu } = await openSidebarMenu();

    expect(
      within(menu).getByTestId(`church-menu-option-${CHURCH_A.churchId}`),
    ).toHaveAttribute('aria-current', 'true');
    expect(
      within(menu).getByTestId(`church-menu-option-${CHURCH_B.churchId}`),
    ).not.toHaveAttribute('aria-current');
  });

  it('switches to the chosen Church and reloads the app into it', async () => {
    asPersona();
    asChurches(CHURCH_A, CHURCH_B);
    activeChurchApiMock.selectActiveChurch.mockResolvedValue({});
    renderShell();

    const { user, menu } = await openSidebarMenu();
    await user.click(
      within(menu).getByTestId(`church-menu-option-${CHURCH_B.churchId}`),
    );

    await waitFor(() =>
      expect(activeChurchApiMock.selectActiveChurch).toHaveBeenCalledWith({
        churchId: CHURCH_B.churchId,
      }),
    );
    await waitFor(() =>
      expect(reloadInto).toHaveBeenCalledWith({
        destination: '/app/dashboard',
      }),
    );
  });

  it('does nothing when the current Church is chosen', async () => {
    asPersona();
    asChurches(CHURCH_A, CHURCH_B);
    renderShell();

    const { user, menu } = await openSidebarMenu();
    await user.click(
      within(menu).getByTestId(`church-menu-option-${CHURCH_A.churchId}`),
    );

    expect(activeChurchApiMock.selectActiveChurch).not.toHaveBeenCalled();
    expect(reloadInto).not.toHaveBeenCalled();
  });

  it('opens the church lobby with the full path, query, and hash kept as the way back', async () => {
    asPersona({ isChurchAdmin: true });
    asChurches(CHURCH_A, CHURCH_B);
    mockPathname = '/app/cycles';
    mockHref = '/app/cycles?view=board#upcoming';
    renderShell();

    const { user, menu } = await openSidebarMenu();
    await user.click(
      within(menu).getByRole('menuitem', { name: m.nav_church_menu_all() }),
    );

    expect(mockNavigate).toHaveBeenCalledWith({
      to: '/app/select-church?redirect=%2Fapp%2Fcycles%3Fview%3Dboard%23upcoming',
    });
  });

  it('opens the church lobby from the mobile drawer and closes the drawer', async () => {
    asPersona();
    asChurches(CHURCH_A, CHURCH_B);
    renderShell();
    const user = userEvent.setup();

    await user.click(screen.getByTestId('mobile-drawer-trigger'));
    const drawer = await screen.findByTestId('mobile-drawer-content');
    await user.click(
      await within(drawer).findByRole('button', {
        name: m.nav_church_menu_all(),
      }),
    );

    expect(mockNavigate).toHaveBeenCalledWith({
      to: '/app/select-church?redirect=%2Fapp%2Fdashboard',
    });
  });

  it('opens the menu from the Church logo when the sidebar is collapsed', async () => {
    asPersona();
    asChurches(CHURCH_A, CHURCH_B);
    renderShell();
    const user = userEvent.setup();
    await user.click(screen.getByTestId('sidebar-toggle'));

    const trigger = await within(screen.getByTestId('sidebar')).findByRole(
      'button',
      { name: m.nav_switch_church_named({ churchName: CHURCH_A.name }) },
    );
    expect(
      trigger.querySelector('[data-testid="church-logo-tile"]'),
    ).not.toBeNull();
    await user.click(trigger);

    expect(await screen.findByRole('menu')).toBeVisible();
  });

  it('opens the menu from the mobile header church name', async () => {
    asPersona();
    asChurches(CHURCH_A, CHURCH_B);
    renderShell();
    const user = userEvent.setup();

    await user.click(
      await within(screen.getByTestId('mobile-top-header')).findByRole(
        'button',
        { name: new RegExp(m.nav_switch_church()) },
      ),
    );

    expect(await screen.findByRole('menu')).toBeVisible();
  });
});

describe('AppShell arrival after a church switch', () => {
  afterEach(() => {
    vi.clearAllMocks();
    document.getElementById('church-opening-cover')?.remove();
  });

  it('lifts the opening cover once the Church is on screen, and says where the User is', async () => {
    asPersona();
    asChurches(CHURCH_A, CHURCH_B);
    const cover = document.createElement('div');
    cover.id = 'church-opening-cover';
    document.body.append(cover);

    renderShell();

    expect(
      await screen.findByText(m.church_arrived({ churchName: CHURCH_A.name })),
    ).toBeInTheDocument();
    expect(cover).toHaveAttribute('data-leaving');
  });

  it('announces nothing on an ordinary load with no cover', async () => {
    asPersona();
    asChurches(CHURCH_A, CHURCH_B);
    renderShell();

    expect(
      await within(screen.getByTestId('sidebar')).findByText(CHURCH_A.name),
    ).toBeVisible();
    expect(
      screen.queryByText(m.church_arrived({ churchName: CHURCH_A.name })),
    ).toBeNull();
  });
});

describe('AppShell Church header (F9)', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('names the Active Church, hides the switch control with one Church, and drops the old product strings', async () => {
    asPersona();
    renderShell();

    const sidebar = screen.getByTestId('sidebar');
    expect(await within(sidebar).findByText(CHURCH_A.name)).toBeVisible();
    expect(
      within(sidebar).queryByRole('button', {
        name: new RegExp(m.nav_switch_church()),
      }),
    ).toBeNull();
    expect(screen.queryByText('Church CRM')).toBeNull();
    expect(screen.queryByText('Scheduling workspace')).toBeNull();
  });

  it('names the Church matching the route context, not the first option', async () => {
    asPersona();
    asChurches(CHURCH_B, CHURCH_A);
    renderShell();

    const sidebar = screen.getByTestId('sidebar');
    expect(await within(sidebar).findByText(CHURCH_A.name)).toBeVisible();
    expect(within(sidebar).queryByText(CHURCH_B.name)).toBeNull();
  });

  it('makes the Church header the switch control with two Churches', async () => {
    asPersona();
    asChurches(CHURCH_A, CHURCH_B);
    renderShell();

    // The visible Church name leads the control's name, the action follows.
    expect(
      await within(screen.getByTestId('sidebar')).findByRole('button', {
        name: new RegExp(`^${CHURCH_A.name}\\s*${m.nav_switch_church()}$`),
      }),
    ).toBeVisible();
  });

  it('shows no switch control, name or old strings while loading', async () => {
    asPersona();
    activeChurchApiMock.listActiveChurchOptions.mockReturnValue(
      new Promise(() => {}),
    );
    renderShell();

    const sidebar = screen.getByTestId('sidebar');
    expect(
      within(sidebar).queryByRole('button', {
        name: new RegExp(m.nav_switch_church()),
      }),
    ).toBeNull();
    const pending = within(sidebar).getByRole('status', {
      name: m.shell_church_loading(),
    });
    expect(pending).toHaveAttribute('aria-busy', 'true');
    await waitFor(() => {
      expect(pending.querySelector('[data-slot="skeleton"]')).not.toBeNull();
    });
    expect(screen.queryByText('Church CRM')).toBeNull();
  });

  it('shows no switch control when the options call fails', async () => {
    asPersona();
    activeChurchApiMock.listActiveChurchOptions.mockRejectedValue(
      new Error('boom'),
    );
    renderShell();

    await waitFor(() =>
      expect(activeChurchApiMock.listActiveChurchOptions).toHaveBeenCalled(),
    );
    expect(
      screen.queryByRole('button', {
        name: new RegExp(m.nav_switch_church()),
      }),
    ).toBeNull();
  });
});

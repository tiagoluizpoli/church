import { m } from '@church/i18n/messages';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '@/components/app-shell';
import { useCycleEventBreadcrumbs } from '@/features/core/calendar/hooks/use-cycle-event-breadcrumbs';
import { AvailabilityDetailPage } from '@/features/scheduling/volunteers/components/availability-detail-page';
import { useAvailabilityCheckBreadcrumb } from '@/features/scheduling/volunteers/hooks/use-availability-check-breadcrumb';
import { CallerCapabilitiesScopeProvider } from '@/shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { activeChurchApiMock } from '@/tests/setup/active-church';
import { callerCapabilitiesState } from '@/tests/setup/caller-capabilities';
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
    isOwner: false,
    availableAreas: ['dashboard'],
    lastOpenedAt: null,
  };
}

const CHURCH_A = church('church-1', 'Igreja Esperança');
const CHURCH_B = church('church-2', 'Igreja Graça');

function asChurches(...churches: ReturnType<typeof church>[]) {
  activeChurchApiMock.listActiveChurchOptions.mockResolvedValue({ churches });
}

function shellTree() {
  return (
    <CallerCapabilitiesScopeProvider churchId="church-1" userId="user-1">
      <AppShell notificationBell={<span data-testid="bell-slot" />}>
        content
      </AppShell>
    </CallerCapabilitiesScopeProvider>
  );
}

function renderShell() {
  return renderWithProviders(shellTree());
}

beforeEach(() => {
  // A reload keeps what the sidebar remembered; a new test is a new browser.
  localStorage.clear();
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

// Opens every folded group, outer first (a folded Module hides its Gerenciar).
async function unfoldAll(nav: HTMLElement): Promise<void> {
  const user = userEvent.setup();
  for (;;) {
    const folded = within(nav)
      .queryAllByRole('button')
      .find((button) => button.getAttribute('aria-expanded') === 'false');
    if (!folded) return;
    await user.click(folded);
  }
}

interface PersonaInput {
  isChurchAdmin?: boolean;
  leadsMinistries?: boolean;
  hasVolunteerMembership?: boolean;
  isResolving?: boolean;
  schedulingOff?: boolean;
  seesBills?: boolean;
}

function asPersona({
  isChurchAdmin = false,
  leadsMinistries = false,
  hasVolunteerMembership = false,
  isResolving = false,
  schedulingOff = false,
  seesBills = false,
}: PersonaInput = {}) {
  mockedUseCallerCapabilities.mockReturnValue(
    callerCapabilitiesState({
      isChurchAdmin,
      leadsMinistries,
      hasVolunteerMembership,
      isResolving,
      schedulingOff,
      seesBills,
    }),
  );
}

const HOME = m.nav_home();
const CHURCH = m.nav_group_church();
const MODULE = m.nav_group_volunteer_scheduling();
const MANAGEMENT = m.nav_group_management();
const SERVING = [m.nav_my_schedule(), m.nav_availability()];
// Igreja's top items, which a leader opens too.
const CHURCH_LEADER = [m.nav_ministries(), m.nav_people()];
// Under Igreja's Gerenciar: the Owner and Admins only.
const CHURCH_MANAGE = [
  m.nav_church_identity(),
  m.nav_event_templates(),
  m.nav_cycles(),
];
const MODULES = m.nav_modules();
// The Owner and Finance only, just before Módulos.
const BILLING = m.nav_billing();
// Everything an Admin sees in Igreja, top items first.
const CHURCH_ADMIN = [...CHURCH_LEADER, ...CHURCH_MANAGE, MODULES];
// An Admin who serves: both sides in Igreja and in the Module.
const HEADINGS = [CHURCH, MANAGEMENT, MODULE, MANAGEMENT];

// h-12 = 12 * 4px = 48px and h-11 = 44px against this repo's unmodified
// default Tailwind spacing scale, at or above the 44px touch-target minimum.
const TOUCH_TARGET_HEIGHT_CLASS = /\bh-12\b/;
const HEADING_TOUCH_TARGET_HEIGHT_CLASS = /\bh-1[12]\b/;

function listName(list: HTMLElement): string | null {
  const labelId = list.getAttribute('aria-labelledby');
  return labelId
    ? (document.getElementById(labelId)?.textContent?.trim() ?? null)
    : null;
}

// Each link as assistive technology meets it: the names of the lists it sits in, then its own.
function navOutline(landmark: HTMLElement): string[] {
  return within(landmark)
    .getAllByRole('link')
    .map((link) => {
      const lists: string[] = [];
      for (
        let node = link.parentElement;
        node && node !== landmark;
        node = node.parentElement
      ) {
        const name = node.tagName === 'UL' ? listName(node) : null;
        if (name) lists.unshift(name);
      }
      return [...lists, link.textContent?.trim()].join(' › ');
    });
}

function navHeadings(landmark: HTMLElement): string[] {
  return within(landmark)
    .queryAllByRole('list')
    .flatMap((list) => listName(list) ?? []);
}

const under = (path: string[], labels: string[]) =>
  labels.map((label) => [...path, label].join(' › '));

const PERSONAS: {
  name: string;
  persona: PersonaInput;
  outline: string[];
  headings: string[];
}[] = [
  { name: 'plain member', persona: {}, outline: [HOME], headings: [] },
  {
    name: 'Volunteer',
    persona: { hasVolunteerMembership: true },
    outline: [HOME, ...under([MODULE], SERVING)],
    headings: [MODULE],
  },
  {
    name: 'leader only',
    persona: { leadsMinistries: true },
    outline: [
      HOME,
      ...under([CHURCH], CHURCH_LEADER),
      ...under([MODULE], [m.nav_schedules()]),
    ],
    headings: [CHURCH, MODULE],
  },
  {
    name: 'leader who serves',
    persona: { leadsMinistries: true, hasVolunteerMembership: true },
    outline: [
      HOME,
      ...under([CHURCH], CHURCH_LEADER),
      ...under([MODULE], SERVING),
      ...under([MODULE, MANAGEMENT], [m.nav_schedules()]),
    ],
    headings: [CHURCH, MODULE, MANAGEMENT],
  },
  {
    name: 'admin only',
    persona: { isChurchAdmin: true },
    outline: [
      HOME,
      ...under([CHURCH], CHURCH_LEADER),
      ...under([CHURCH, MANAGEMENT], [...CHURCH_MANAGE, MODULES]),
      ...under([MODULE], [m.nav_schedules()]),
    ],
    headings: [CHURCH, MANAGEMENT, MODULE],
  },
  {
    name: 'admin who serves',
    persona: { isChurchAdmin: true, hasVolunteerMembership: true },
    outline: [
      HOME,
      ...under([CHURCH], CHURCH_LEADER),
      ...under([CHURCH, MANAGEMENT], [...CHURCH_MANAGE, MODULES]),
      ...under([MODULE], SERVING),
      ...under([MODULE, MANAGEMENT], [m.nav_schedules()]),
    ],
    headings: HEADINGS,
  },
  {
    name: 'Owner',
    persona: { isChurchAdmin: true, seesBills: true },
    outline: [
      HOME,
      ...under([CHURCH], CHURCH_LEADER),
      ...under([CHURCH, MANAGEMENT], [...CHURCH_MANAGE, BILLING, MODULES]),
      ...under([MODULE], [m.nav_schedules()]),
    ],
    headings: [CHURCH, MANAGEMENT, MODULE],
  },
  {
    name: 'Finance only',
    persona: { seesBills: true },
    outline: [HOME, ...under([CHURCH], [BILLING])],
    headings: [CHURCH],
  },
];

// While Volunteer Scheduling is off its group goes, and no Core item moves.
const SCHEDULING_OFF_PERSONAS: {
  name: string;
  persona: PersonaInput;
  outline: string[];
  headings: string[];
}[] = [
  { name: 'plain member', persona: {}, outline: [HOME], headings: [] },
  {
    name: 'Volunteer',
    persona: { hasVolunteerMembership: true },
    outline: [HOME],
    headings: [],
  },
  {
    name: 'leader who serves',
    persona: { leadsMinistries: true, hasVolunteerMembership: true },
    outline: [HOME, ...under([CHURCH], CHURCH_LEADER)],
    headings: [CHURCH],
  },
  {
    name: 'Owner or Admin who serves',
    persona: { isChurchAdmin: true, hasVolunteerMembership: true },
    outline: [
      HOME,
      ...under([CHURCH], CHURCH_LEADER),
      ...under([CHURCH, MANAGEMENT], [...CHURCH_MANAGE, MODULES]),
    ],
    headings: [CHURCH, MANAGEMENT],
  },
  {
    name: 'Finance only',
    persona: { seesBills: true },
    outline: [HOME, ...under([CHURCH], [BILLING])],
    headings: [CHURCH],
  },
];

describe('AppShell Module nav per persona (#1431)', () => {
  afterEach(() => {
    vi.clearAllMocks();
    mockPathname = '/app/dashboard';
    mockHref = '/app/dashboard';
  });

  it('names the new headings in pt-BR and English', () => {
    expect(m.nav_group_church({}, { locale: 'pt-BR' })).toBe('Igreja');
    expect(m.nav_group_church({}, { locale: 'en' })).toBe('Church');
    expect(m.nav_group_volunteer_scheduling({}, { locale: 'pt-BR' })).toBe(
      'Escala de voluntários',
    );
    expect(m.nav_group_volunteer_scheduling({}, { locale: 'en' })).toBe(
      'Volunteer scheduling',
    );
    expect(m.nav_group_management({}, { locale: 'pt-BR' })).toBe('Gerenciar');
    expect(m.nav_group_management({}, { locale: 'en' })).toBe('Manage');
  });

  it.each(
    PERSONAS,
  )('shows the right groups and items for $name, same in sidebar and drawer', async ({
    persona,
    outline,
    headings,
  }) => {
    asPersona(persona);

    renderShell();

    const sidebar = screen.getByTestId('sidebar');
    expect(navOutline(sidebar)).toEqual(outline);
    expect(navHeadings(sidebar)).toEqual(headings);
    for (const heading of headings) {
      // Igreja and a Module each have a Gerenciar of their own.
      expect(
        within(sidebar).getAllByRole('list', { name: heading }),
      ).not.toEqual([]);
    }
    for (const retired of ['Servindo', 'Liderança', 'Escalação']) {
      expect(within(sidebar).queryByText(retired)).not.toBeInTheDocument();
    }

    await userEvent.setup().click(screen.getByTestId('mobile-drawer-trigger'));
    const drawer = await findDrawerNav();
    // The drawer opens only the current page's path (#1432).
    await unfoldAll(drawer);
    expect(navOutline(drawer)).toEqual(outline);
    expect(navHeadings(drawer)).toEqual(headings);
  });

  it.each(
    SCHEDULING_OFF_PERSONAS,
  )('drops the Scheduling group while it is off for $name, same in sidebar and drawer', async ({
    persona,
    outline,
    headings,
  }) => {
    asPersona({ ...persona, schedulingOff: true });

    renderShell();

    const sidebar = screen.getByTestId('sidebar');
    expect(navOutline(sidebar)).toEqual(outline);
    expect(navHeadings(sidebar)).toEqual(headings);

    await userEvent.setup().click(screen.getByTestId('mobile-drawer-trigger'));
    const drawer = await findDrawerNav();
    await unfoldAll(drawer);
    expect(navOutline(drawer)).toEqual(outline);
    expect(navHeadings(drawer)).toEqual(headings);
  });

  it('gives Escalas its own icon, not the Pessoas one', () => {
    asPersona({ isChurchAdmin: true });

    renderShell();

    const sidebar = screen.getByTestId('sidebar');
    const iconOf = (name: string) =>
      within(sidebar)
        .getByRole('link', { name })
        .querySelector('svg')
        ?.getAttribute('class');
    expect(iconOf(m.nav_schedules())).toContain('lucide-clipboard-list');
    expect(iconOf(m.nav_schedules())).not.toEqual(iconOf(m.nav_people()));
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
      railOwner: `${m.nav_group_management()}: ${m.nav_schedules()}`,
    },
    {
      page: 'a Ministry',
      path: '/app/ministries/ministry-1/members',
      owner: m.nav_ministries(),
      railOwner: m.nav_ministries(),
    },
    {
      page: 'a person',
      path: '/app/people/member-1',
      owner: m.nav_people(),
      railOwner: m.nav_people(),
    },
  ])('on $page page', ({ path, owner, railOwner }) => {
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

      expect(current(screen.getByTestId('sidebar'))).toEqual([railOwner]);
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
    { path: '/app/notifications', name: () => m.notification_inbox_title() },
    { path: '/app/no-access', name: () => m.no_access_title() },
    {
      path: '/app/invitations/ministry/invitation-1',
      name: () => m.shell_invitation_title(),
    },
    {
      path: '/app/invitations/church/invitation-1/review',
      name: () => m.shell_invitation_title(),
    },
  ])('names $path in the phone header though no menu entry owns it', ({
    path,
    name,
  }) => {
    asPersona({ hasVolunteerMembership: true });
    mockPathname = path;
    mockHref = path;
    renderShell();

    expect(
      within(screen.getByTestId('mobile-top-header')).getByText(name()),
    ).toBeInTheDocument();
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
    const user = userEvent.setup();
    await user.click(screen.getByTestId('sidebar-toggle'));

    const sidebar = screen.getByTestId('sidebar');
    for (const heading of HEADINGS) {
      expect(within(sidebar).queryByText(heading)).not.toBeInTheDocument();
    }
    expect(within(sidebar).queryAllByRole('list')).toEqual([]);
    expect(
      within(sidebar).getByRole('link', { name: m.nav_ministries() }),
    ).toBeInTheDocument();
    expect(
      within(sidebar).getByRole('link', { name: m.nav_my_schedule() }),
    ).toBeInTheDocument();
    const schedules = within(sidebar).getByRole('link', {
      name: 'Gerenciar: Escalas',
    });
    await user.hover(schedules);
    expect(await screen.findByText('Gerenciar · Escalas')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: m.nav_expand_sidebar() }),
    ).toBeInTheDocument();
  });

  it('keeps the plain label in the rail for a manage item with no Gerenciar sub-group', async () => {
    asPersona({ isChurchAdmin: true });

    renderShell();
    await userEvent.setup().click(screen.getByTestId('sidebar-toggle'));

    expect(
      within(screen.getByTestId('sidebar')).getByRole('link', {
        name: m.nav_schedules(),
      }),
    ).toBeInTheDocument();
  });

  it('folds the groups that arrive after the menu was opened, and keeps what was tapped (#1898)', async () => {
    const user = userEvent.setup();
    mockPathname = '/app/schedules';
    asPersona({ isResolving: true });
    const view = renderShell();
    const trigger = screen.getByTestId('mobile-drawer-trigger');
    await user.click(trigger);
    const drawer = await findDrawerNav();
    const headings = () =>
      within(drawer)
        .queryAllByRole('button')
        .map((button) => button.getAttribute('aria-expanded'));
    expect(headings()).toEqual([]);

    // Church folded; Scheduling holds the current page.
    asPersona({ isChurchAdmin: true, hasVolunteerMembership: false });
    view.rerender(shellTree());
    expect(headings()).toEqual(['false', 'true']);

    const [church, scheduling] = within(drawer).getAllByRole('button');
    await user.click(church as HTMLElement);
    await user.click(scheduling as HTMLElement);
    // Serving loads later and brings a Manage sub-group under the folded Module.
    asPersona({ isChurchAdmin: true, hasVolunteerMembership: true });
    view.rerender(shellTree());
    expect(headings()).toEqual(['true', 'false', 'false']);
    await user.click(
      within(drawer).getByRole('button', {
        name: new RegExp(m.nav_group_volunteer_scheduling()),
      }),
    );
    expect(headings()).toEqual(['true', 'false', 'true', 'true']);

    // The next opening starts from the rule again.
    await user.click(screen.getByRole('button', { name: m.shell_close() }));
    // jsdom never ends vaul's close, so the body still ignores the pointer.
    fireEvent.click(trigger);
    expect(
      within(await findDrawerNav())
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-expanded')),
    ).toEqual(['false', 'true', 'true']);
  });

  it('sizes drawer links and headings at or above the 44px touch-target minimum', async () => {
    asPersona({ isChurchAdmin: true, hasVolunteerMembership: true });

    renderShell();
    await userEvent.setup().click(screen.getByTestId('mobile-drawer-trigger'));

    const drawer = await findDrawerNav();
    // The drawer opens only the current page's path (#1432).
    await unfoldAll(drawer);
    for (const link of within(drawer).getAllByRole('link')) {
      expect(link.className).toMatch(TOUCH_TARGET_HEIGHT_CLASS);
    }
    const headings = within(drawer)
      .getAllByRole('list')
      .flatMap((list) => {
        const labelId = list.getAttribute('aria-labelledby');
        return labelId ? [document.getElementById(labelId)] : [];
      });
    expect(headings).toHaveLength(HEADINGS.length);
    for (const heading of headings) {
      expect(heading?.className).toMatch(HEADING_TOUCH_TARGET_HEIGHT_CLASS);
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
    ['settings', () => m.ministry_tab_settings()],
    ['settings/general', () => m.ministry_tab_settings()],
    ['settings/scheduling', () => m.ministry_tab_settings()],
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

  it.each([
    ['Kids', false],
    ['Louvor e Adoração', true],
  ])('keeps room for a cut name only where one can be cut (%s)', (name, hasFloor) => {
    asPersona({ isChurchAdmin: true });
    const ministryId = '33333333-3333-4333-8333-333333333331';
    mockPathname = `/app/ministries/${ministryId}/members`;

    renderWithProviders(
      <AppShell
        notificationBell={null}
        breadcrumbOverrides={[{ segment: ministryId, label: name }]}
      >
        content
      </AppShell>,
    );

    const item = within(screen.getByTestId('breadcrumbs'))
      .getByText(name)
      .closest('li') as HTMLElement;
    expect(item.classList.contains('min-w-0')).toBe(hasFloor);
    expect(item.querySelector('.min-w-12') !== null).toBe(hasFloor);
  });

  it('reads Home › Ministries › name › Settings › time on the page of a time', () => {
    asPersona({ leadsMinistries: true });
    const ministryId = '33333333-3333-4333-8333-333333333331';
    const blockId = '55555555-5555-4555-8555-555555555551';
    mockPathname = `/app/ministries/${ministryId}/settings/scheduling/${blockId}`;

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
      m.ministry_tab_settings(),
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

describe('AppShell group folding (#1432)', () => {
  const HINT = m.nav_contains_current_page();
  const ADMIN_WHO_SERVES = {
    isChurchAdmin: true,
    hasVolunteerMembership: true,
  };
  const foldButton = (nav: HTMLElement, name: string) =>
    within(nav).getByRole('button', { name });
  // Igreja and a Module each have a Gerenciar: found inside its group's list.
  const manageButton = (
    nav: HTMLElement,
    group: string,
    name: string = MANAGEMENT,
  ) => foldButton(within(nav).getByRole('list', { name: group }), name);
  const linkNames = (nav: HTMLElement) =>
    within(nav)
      .queryAllByRole('link')
      .map((link) => link.getAttribute('aria-label') ?? link.textContent);

  afterEach(() => {
    vi.clearAllMocks();
    mockPathname = '/app/dashboard';
    mockHref = '/app/dashboard';
  });

  it('names the current-page hint in pt-BR and English', () => {
    expect(m.nav_contains_current_page({}, { locale: 'pt-BR' })).toBe(
      '(contém a página atual)',
    );
    expect(m.nav_contains_current_page({}, { locale: 'en' })).toBe(
      '(contains the current page)',
    );
  });

  it('opens every group on a first desktop visit', () => {
    asPersona(ADMIN_WHO_SERVES);

    renderShell();

    const sidebar = screen.getByTestId('sidebar');
    for (const heading of HEADINGS) {
      for (const button of within(sidebar).getAllByRole('button', {
        name: heading,
      })) {
        expect(button).toHaveAttribute('aria-expanded', 'true');
      }
    }
  });

  it.each([
    { heading: CHURCH, items: CHURCH_ADMIN },
    { heading: MODULE, items: [...SERVING, m.nav_schedules()] },
    {
      heading: MANAGEMENT,
      group: CHURCH,
      items: [...CHURCH_MANAGE, MODULES],
    },
  ])('folds and unfolds $heading with its own chevron button', async ({
    heading,
    group,
    items,
  }) => {
    asPersona(ADMIN_WHO_SERVES);
    renderShell();
    const user = userEvent.setup();
    const sidebar = screen.getByTestId('sidebar');
    const scope = group
      ? within(sidebar).getByRole('list', { name: group })
      : sidebar;
    const button = foldButton(scope, heading);
    const list = document.getElementById(
      button.getAttribute('aria-controls') ?? '',
    );
    expect(list).toBe(within(scope).getByRole('list', { name: heading }));
    expect(button.querySelector('svg.lucide-chevron-down')).not.toBeNull();

    await user.click(button);

    expect(button).toHaveAttribute('aria-expanded', 'false');
    for (const item of items) {
      expect(
        within(sidebar).queryByRole('link', { name: item }),
      ).not.toBeInTheDocument();
    }
    const outline = navOutline(sidebar);
    expect(outline).toContain(HOME);

    await user.click(button);

    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(navOutline(sidebar)).toEqual(PERSONAS[5].outline);
  });

  it('remembers folded groups across a reload', async () => {
    asPersona(ADMIN_WHO_SERVES);
    const { unmount } = renderShell();
    const user = userEvent.setup();
    let sidebar = screen.getByTestId('sidebar');
    await user.click(foldButton(sidebar, CHURCH));
    await user.click(manageButton(sidebar, MODULE));

    unmount();
    renderShell();

    sidebar = screen.getByTestId('sidebar');
    expect(foldButton(sidebar, CHURCH)).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(foldButton(sidebar, MODULE)).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(manageButton(sidebar, MODULE)).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(navOutline(sidebar)).toEqual([HOME, ...under([MODULE], SERVING)]);
  });

  it('remembers the icon rail across a reload', async () => {
    asPersona(ADMIN_WHO_SERVES);
    const { unmount } = renderShell();
    await userEvent.setup().click(screen.getByTestId('sidebar-toggle'));

    unmount();
    renderShell();

    expect(screen.getByTestId('sidebar-toggle')).toHaveAccessibleName(
      m.nav_expand_sidebar(),
    );
    expect(
      within(screen.getByTestId('sidebar')).queryAllByRole('list'),
    ).toEqual([]);
  });

  it('shows every visible item in the rail whatever is folded', async () => {
    asPersona(ADMIN_WHO_SERVES);
    renderShell();
    const user = userEvent.setup();
    const sidebar = screen.getByTestId('sidebar');
    await user.click(foldButton(sidebar, CHURCH));
    await user.click(foldButton(sidebar, MODULE));

    await user.click(screen.getByTestId('sidebar-toggle'));

    expect(linkNames(sidebar)).toEqual([
      HOME,
      ...CHURCH_LEADER,
      ...[...CHURCH_MANAGE, MODULES].map((item) => `${MANAGEMENT}: ${item}`),
      ...SERVING,
      `${MANAGEMENT}: ${m.nav_schedules()}`,
    ]);
  });

  it('hints the current page on a folded group that holds it, and only there', async () => {
    asPersona(ADMIN_WHO_SERVES);
    mockPathname = '/app/cycles/cycle-1';
    renderShell();
    const user = userEvent.setup();
    const sidebar = screen.getByTestId('sidebar');
    expect(within(sidebar).queryByText(HINT)).not.toBeInTheDocument();

    await user.click(manageButton(sidebar, CHURCH));

    expect(
      manageButton(sidebar, CHURCH, `${MANAGEMENT} ${HINT}`),
    ).toHaveAttribute('aria-expanded', 'false');
    expect(within(sidebar).getAllByText(HINT)).toHaveLength(1);

    await user.click(manageButton(sidebar, CHURCH, `${MANAGEMENT} ${HINT}`));

    expect(within(sidebar).queryByText(HINT)).not.toBeInTheDocument();

    await user.click(foldButton(sidebar, CHURCH));

    expect(foldButton(sidebar, `${CHURCH} ${HINT}`)).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(foldButton(sidebar, MODULE)).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(within(sidebar).getAllByText(HINT)).toHaveLength(1);
  });

  it('opens the drawer on the current page path only, ignoring the desktop memory', async () => {
    asPersona(ADMIN_WHO_SERVES);
    mockPathname = '/app/cycles/cycle-1';
    renderShell();
    const user = userEvent.setup();
    const sidebar = screen.getByTestId('sidebar');
    // Remembered on desktop: Igreja folded, the Module open.
    await user.click(foldButton(sidebar, CHURCH));

    await user.click(screen.getByTestId('mobile-drawer-trigger'));
    const drawer = await findDrawerNav();

    expect(foldButton(drawer, CHURCH)).toHaveAttribute('aria-expanded', 'true');
    expect(manageButton(drawer, CHURCH)).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(foldButton(drawer, MODULE)).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    const igreja = [
      HOME,
      ...under([CHURCH], CHURCH_LEADER),
      ...under([CHURCH, MANAGEMENT], [...CHURCH_MANAGE, MODULES]),
    ];
    expect(navOutline(drawer)).toEqual(igreja);

    // Any other group opens with one tap.
    await user.click(foldButton(drawer, MODULE));
    expect(navOutline(drawer)).toEqual([
      ...igreja,
      ...under([MODULE], SERVING),
    ]);
    await user.click(manageButton(drawer, MODULE));
    expect(navOutline(drawer)).toEqual(PERSONAS[5].outline);

    // Each opening starts again from the current path. The closing drawer
    // still blocks pointer events in jsdom, where its animation never ends.
    await user.click(within(drawer).getByRole('link', { name: HOME }));
    fireEvent.click(screen.getByTestId('mobile-drawer-trigger'));
    expect(foldButton(await findDrawerNav(), MODULE)).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('falls back to every group open when local storage is unavailable', async () => {
    const original = Object.getOwnPropertyDescriptor(window, 'localStorage');
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('denied', 'SecurityError');
      },
    });
    try {
      asPersona(ADMIN_WHO_SERVES);
      renderShell();
      const sidebar = screen.getByTestId('sidebar');
      expect(navOutline(sidebar)).toEqual(PERSONAS[5].outline);

      await userEvent.setup().click(foldButton(sidebar, CHURCH));

      expect(foldButton(sidebar, CHURCH)).toHaveAttribute(
        'aria-expanded',
        'false',
      );
    } finally {
      if (original) Object.defineProperty(window, 'localStorage', original);
    }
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

  it('keeps the toggle inside the sidebar, after its nav, in both states (#1487 P23)', async () => {
    asPersona();

    renderShell();
    const sidebar = screen.getByTestId('sidebar');
    const toggle = screen.getByTestId('sidebar-toggle');
    const nav = within(sidebar).getByRole('navigation');

    expect(sidebar).toContainElement(toggle);
    expect(
      nav.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    await userEvent.setup().click(toggle);

    expect(sidebar).toContainElement(screen.getByTestId('sidebar-toggle'));
  });

  it('starts the desktop top bar with the breadcrumbs, not a control (#1487 P23)', () => {
    asPersona();

    renderShell();
    const topbar = screen.getByTestId('desktop-topbar');

    expect(within(topbar).queryByTestId('sidebar-toggle')).toBeNull();
    expect(topbar.firstElementChild).toBe(screen.getByTestId('breadcrumbs'));
  });

  it('toggles from the keyboard, keeping focus on the toggle (#1487 P23)', async () => {
    asPersona();

    renderShell();
    const user = userEvent.setup();
    const toggle = screen.getByTestId('sidebar-toggle');
    toggle.focus();

    await user.keyboard('{Enter}');

    expect(screen.getByTestId('sidebar-toggle')).toHaveFocus();
    expect(screen.getByTestId('sidebar-toggle')).toHaveAccessibleName(
      m.nav_expand_sidebar(),
    );

    await user.keyboard(' ');

    expect(screen.getByTestId('sidebar-toggle')).toHaveFocus();
    expect(screen.getByTestId('sidebar-toggle')).toHaveAccessibleName(
      m.nav_collapse_sidebar(),
    );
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

  // The church's name in the phone header already opens the list (#2061).
  it('holds no churches row or account label in the mobile drawer', async () => {
    asPersona();
    asChurches(CHURCH_A, CHURCH_B);
    renderShell();

    await userEvent.setup().click(screen.getByTestId('mobile-drawer-trigger'));
    const drawer = await screen.findByTestId('mobile-drawer-content');
    await within(drawer).findByRole('navigation');

    expect(
      within(drawer).queryByRole('button', { name: m.nav_church_menu_all() }),
    ).toBeNull();
    expect(within(drawer).queryByText('Conta')).toBeNull();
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

describe('AppShell tab title', () => {
  afterEach(() => {
    mockPathname = '/app/dashboard';
  });

  it('names the tab after the page, without the Church', () => {
    asPersona({ isChurchAdmin: true });
    mockPathname = '/app/people';
    renderShell();

    expect(document.title).toBe(`${m.nav_people()} | Church`);
  });

  it("keeps the section's name while a record's own is not known", () => {
    asPersona({ isChurchAdmin: true });
    mockPathname = '/app/people/0b0f6a52-1c2d-4e3f-8a9b-1234567890ab';
    renderShell();

    expect(document.title).toBe(`${m.nav_people()} | Church`);
  });
});

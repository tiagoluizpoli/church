import { m } from '@church/i18n/messages';
import { focusManager, onlineManager } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GetAvailabilityCheck200 } from '@/infrastructure/api/churchAPI.schemas';
import { resolvedActiveChurchStatus } from '@/tests/setup/active-church';
import { callerCapabilitiesFixture } from '@/tests/setup/caller-capabilities';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { mswServer } from '@/tests/setup/msw';
import { renderRoute } from '@/tests/setup/render-route';
import { queryClient } from '@/utils/api';

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    getSession: vi
      .fn()
      .mockResolvedValue({ data: { user: { id: 'u1' }, session: {} } }),
    useSession: () => ({ data: { user: { name: 'Any Caller' } } }),
  },
}));

vi.mock('@/components/app-shell', () => ({
  AppShell: ({ children }: ChildrenProps) => children,
}));

vi.mock('@/components/theme-provider', () => ({
  ThemeProvider: ({ children }: ChildrenProps) => children,
}));

vi.mock('@/components/ui/sonner', async () => ({
  Toaster: (await import('sonner')).Toaster,
}));

const API = 'http://localhost:3000/api/v1';
const ID = '22222222-2222-4222-8222-222222222222';
const TWO_MINUTES_MS = 120_000;
/** The server's own sentence for a Module that is off. */
const SENTENCE = 'Este módulo está desligado nesta igreja (do servidor).';
const REFUSED = { error: 'BOOM', message: 'Falhou.' };

const CHECK: GetAvailabilityCheck200 = {
  id: ID,
  cycleId: ID,
  cycleName: 'Outubro 2026',
  ministryId: ID,
  ministryName: 'Kids',
  state: 'pending',
  answerBy: null,
  readOnly: false,
  days: [
    {
      date: '2099-10-04',
      state: 'open',
      shifts: [
        {
          shiftId: 'morning',
          eventId: 'event-1',
          eventTitle: 'Culto da manhã',
          label: 'Bebês',
          startTime: '2099-10-04T12:00:00Z',
          endTime: '2099-10-04T14:00:00Z',
          available: true,
          published: false,
          assigned: false,
          answerable: true,
        },
      ],
    },
  ],
  counts: { openDays: 1, pastDays: 0, publishedDays: 0, openShifts: 1 },
};

/** Core's paths this suite's pages read; every other request is Scheduling's. */
const CORE_PATHS =
  /^\/api\/v1\/(active-church|caller-capabilities|notifications|volunteer\/dashboard)/;

const persona = { hasVolunteerMembership: true };
let server: {
  /** What the capabilities answer says; `failing` refuses it. */
  access: 'on' | 'off' | 'failing' | 'hanging';
  accessAfterFirstRead?: 'off';
  /** Whether Scheduling's own operations answer. */
  scheduling: 'on' | 'off';
  caller: Parameters<typeof callerCapabilitiesFixture>[0];
};
let accessReads: number;
let schedulingRequests: string[];

const moduleOff = () =>
  HttpResponse.json(
    { error: 'MODULE_OFF', message: SENTENCE },
    { status: 403 },
  );

beforeEach(() => {
  server = { access: 'on', scheduling: 'on', caller: persona };
  accessReads = 0;
  schedulingRequests = [];
  mswServer.use(
    http.get(`${API}/active-church/status`, () =>
      HttpResponse.json(resolvedActiveChurchStatus()),
    ),
    http.get(`${API}/active-church/options`, () =>
      HttpResponse.json({
        churches: [{ churchId: 'church-1', name: 'Igreja Graça' }],
      }),
    ),
    http.get(`${API}/caller-capabilities`, async () => {
      accessReads += 1;
      if (accessReads > 1 && server.accessAfterFirstRead)
        server.access = server.accessAfterFirstRead;
      if (server.access === 'hanging') return new Promise<never>(() => {});
      if (server.access === 'failing')
        return HttpResponse.json(REFUSED, { status: 422 });
      return HttpResponse.json(
        callerCapabilitiesFixture({
          ...server.caller,
          schedulingOff: server.access === 'off',
        }),
      );
    }),
    http.get(`${API}/people/ownership-transfer`, () =>
      HttpResponse.json({ pending: null }),
    ),
    http.get(`${API}/notifications`, () =>
      HttpResponse.json({ items: [], unreadCount: 0, nextCursor: null }),
    ),
    http.all(`${API}/*`, ({ request }) => {
      const { pathname } = new URL(request.url);
      if (CORE_PATHS.test(pathname))
        return HttpResponse.json({
          nextAssignment: null,
          upcomingAssignments: [],
          unreadNotificationCount: 0,
          notificationPreview: [],
          ministryOptions: [],
          servingHistory: [],
          scheduledByMonth: [],
        });
      schedulingRequests.push(`${request.method} ${pathname}`);
      if (server.scheduling === 'off') return moduleOff();
      return HttpResponse.json(
        pathname.endsWith('/availability-checks') ? { checks: [] } : CHECK,
      );
    }),
  );
});

afterEach(() => {
  queryClient.clear();
  focusManager.setFocused(undefined);
  onlineManager.setOnline(true);
  vi.useRealTimers();
});

const open = (initialPath: string) => renderRoute({ initialPath, queryClient });
const findOffScreen = () =>
  screen.findByRole('heading', { level: 1, name: m.scheduling_off_title() });
const offScreen = () => screen.queryByText(m.scheduling_off_title());

/** Turns Scheduling off on the server, for its operations and the access alike. */
function turnOff() {
  server.access = 'off';
  server.scheduling = 'off';
}

/** The page opens on an access that still says on, and its own read is the first to be refused. */
function goesOffAfterFirstAccessRead() {
  server.scheduling = 'off';
  server.accessAfterFirstRead = 'off';
}

describe('Scheduling pages while the Module is off', () => {
  const PAGES = [
    '/app/my-schedule',
    `/app/my-schedule/${ID}`,
    `/app/my-schedule/${ID}/${ID}`,
    '/app/availability',
    `/app/availability/${ID}`,
    '/app/schedules',
    `/app/schedules?cycleId=${ID}&ministryIds=${ID}`,
    `/app/schedules/${ID}/${ID}`,
    `/app/schedules/${ID}/${ID}/slots/${ID}`,
    `/app/schedules/${ID}/${ID}/assign`,
  ];

  it.each(
    PAGES,
  )('shows the off screen on %s, whoever opens it, and asks Scheduling nothing', async (path) => {
    turnOff();
    server.caller = {};
    open(path);

    expect(await findOffScreen()).toHaveFocus();
    expect(
      screen.getByRole('region', { name: m.scheduling_off_title() }),
    ).toHaveTextContent(m.scheduling_off_ask_admin());
    expect(
      screen.getByRole('link', { name: m.shell_error_go_home() }),
    ).toHaveAttribute('href', '/app');
    expect(schedulingRequests).toEqual([]);
  });

  it('gives an Admin Módulos as the main button, Início second, and nobody to ask', async () => {
    turnOff();
    server.caller = { isChurchAdmin: true };
    open('/app/availability');

    await findOffScreen();
    const panel = screen.getByRole('region', {
      name: m.scheduling_off_title(),
    });
    const links = within(panel).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual([
      'Abrir Módulos',
      m.shell_error_go_home(),
    ]);
    expect(links[0]).toHaveAttribute('href', '/app/modules');
    expect(links[0]).toHaveClass('bg-primary');
    expect(links[1]).not.toHaveClass('bg-primary');
    expect(panel).not.toHaveTextContent(m.scheduling_off_ask_admin());
  });

  it('gives a leader no link to Módulos', async () => {
    turnOff();
    server.caller = { ledMinistries: 1 };
    open('/app/schedules');

    await findOffScreen();
    expect(screen.queryByRole('link', { name: 'Abrir Módulos' })).toBeNull();
    expect(screen.getByText(m.scheduling_off_ask_admin())).toBeVisible();
  });

  it.each(
    PAGES,
  )('waits on %s while the access loads: no off screen, no Scheduling request', async (path) => {
    server.access = 'hanging';
    open(path);

    expect(
      await screen.findByRole('status', { name: m.shell_route_loading() }),
    ).toBeVisible();
    expect(offScreen()).not.toBeInTheDocument();
    expect(schedulingRequests).toEqual([]);
  });

  it('tells a person who serves nowhere the same as today while it is on', async () => {
    server.caller = {};
    open('/app/my-schedule');

    expect(await screen.findByText(m.shell_not_serving())).toBeVisible();
    expect(offScreen()).not.toBeInTheDocument();
  });

  it('opens the page while it is on', async () => {
    open('/app/availability');

    expect(
      await screen.findByRole('heading', { name: m.nav_availability() }),
    ).toBeVisible();
    // The heading can show before the page's request is answered.
    await waitFor(() =>
      expect(schedulingRequests).toEqual([
        'GET /api/v1/volunteer/availability-checks',
      ]),
    );
  });

  it('keeps its own error when the access cannot be read', async () => {
    server.access = 'failing';
    open('/app/availability');

    expect(
      await screen.findByText(
        m.shell_capabilities_error(),
        {},
        { timeout: 15_000 },
      ),
    ).toBeVisible();
    expect(offScreen()).not.toBeInTheDocument();
  });
});

describe('an open page when Scheduling goes off', () => {
  it('gives a refused read the off screen, with no error on the way', async () => {
    const texts = new Set<string>();
    const watch = new MutationObserver(() =>
      texts.add(document.body.textContent ?? ''),
    );
    watch.observe(document.body, { childList: true, subtree: true });
    goesOffAfterFirstAccessRead();
    open(`/app/availability/${ID}`);

    expect(await findOffScreen()).toBeVisible();
    watch.disconnect();
    for (const text of texts) {
      expect(text).not.toContain(m.shell_not_serving());
      expect(text).not.toContain(m.availability_detail_load_error());
      expect(text).not.toContain(SENTENCE);
    }
    expect(accessReads).toBe(2);
  });

  it('gives a refused save the off screen, with no error on the way', async () => {
    open(`/app/availability/${ID}`);
    await screen.findByText('Bebês');
    turnOff();

    await userEvent.click(
      screen.getByRole('button', { name: m.availability_detail_confirm() }),
    );

    expect(await findOffScreen()).toBeVisible();
    expect(schedulingRequests.at(-1)).toMatch(/^(PUT|POST|PATCH) /);
    expect(screen.queryByText(SENTENCE)).not.toBeInTheDocument();
    expect(screen.queryByText(m.common_generic_error())).toBeNull();
    expect(accessReads).toBe(2);
  });

  it("shows the server's own sentence when the access cannot be read again", async () => {
    open(`/app/availability/${ID}`);
    await screen.findByText('Bebês');
    server.access = 'failing';
    server.scheduling = 'off';

    await userEvent.click(
      screen.getByRole('button', { name: m.availability_detail_confirm() }),
    );

    expect(await screen.findByText(SENTENCE)).toBeVisible();
    expect(accessReads).toBe(2);
    expect(screen.getByText('Bebês')).toBeVisible();
  });

  it('reads the access once, and says so, when the server keeps answering MODULE_OFF', async () => {
    server.scheduling = 'off';
    open('/app/availability');

    expect(await screen.findByText(SENTENCE)).toBeVisible();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(accessReads).toBe(2);
    expect(schedulingRequests).toHaveLength(1);
  });

  it('takes only the Scheduling section off Início, a Core page', async () => {
    goesOffAfterFirstAccessRead();
    mswServer.use(
      http.get(`${API}/notifications`, () =>
        HttpResponse.json({ items: [], unreadCount: 2, nextCursor: null }),
      ),
    );
    open('/app');

    expect(
      await screen.findByRole('heading', { name: m.home_updates_title() }),
    ).toBeVisible();
    await waitFor(() => expect(accessReads).toBe(2));
    expect(screen.queryByText(SENTENCE)).not.toBeInTheDocument();
  });
});

describe('the off screen when Scheduling comes back on', () => {
  beforeEach(() => {
    turnOff();
  });

  const turnOn = () => {
    server.access = 'on';
    server.scheduling = 'on';
  };

  it('gives way to the page on returning to the tab', async () => {
    open(`/app/availability/${ID}`);
    await findOffScreen();
    turnOn();

    act(() => focusManager.setFocused(false));
    act(() => focusManager.setFocused(true));

    expect(await screen.findByText('Bebês')).toBeVisible();
    expect(offScreen()).not.toBeInTheDocument();
  });

  it('gives way to the page on reconnecting', async () => {
    open(`/app/availability/${ID}`);
    await findOffScreen();
    turnOn();

    act(() => onlineManager.setOnline(false));
    act(() => onlineManager.setOnline(true));

    expect(await screen.findByText('Bebês')).toBeVisible();
  });

  it('checks again every 2 minutes by itself', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    open(`/app/availability/${ID}`);
    await findOffScreen();
    expect(accessReads).toBe(1);

    await act(() => vi.advanceTimersByTimeAsync(TWO_MINUTES_MS - 5000));
    expect(accessReads).toBe(1);
    await act(() => vi.advanceTimersByTimeAsync(6000));
    await waitFor(() => expect(accessReads).toBe(2));
    expect(offScreen()).toBeInTheDocument();

    turnOn();
    await act(() => vi.advanceTimersByTimeAsync(TWO_MINUTES_MS));
    expect(await screen.findByText('Bebês')).toBeVisible();
  });
});

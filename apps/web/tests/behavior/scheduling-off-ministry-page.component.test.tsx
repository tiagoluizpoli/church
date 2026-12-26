import { m } from '@church/i18n/messages';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
const MINISTRY_ID = '33333333-3333-4333-8333-333333333331';
const BLOCK_ID = '33333333-3333-4333-8333-333333333332';
const PAGE = `/app/ministries/${MINISTRY_ID}`;
const SENTENCE = 'Este módulo está desligado nesta igreja (do servidor).';

/** The reads and saves of a Ministry that are Scheduling's. */
const SCHEDULING_PATHS =
  /\/(scheduling|usual-setups?|event-groups|event-templates)(\/|$)/;

const ADMIN = { isChurchAdmin: true };
const LEADER = { ledMinistries: 1 };

let isOff: boolean;
let caller: Parameters<typeof callerCapabilitiesFixture>[0];
let schedulingRequests: string[];

const ministry = {
  id: MINISTRY_ID,
  churchId: 'church-1',
  name: 'Louvor',
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-11-01T00:00:00Z',
};

beforeEach(() => {
  isOff = true;
  caller = ADMIN;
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
    http.get(`${API}/caller-capabilities`, () =>
      HttpResponse.json(
        callerCapabilitiesFixture({ ...caller, schedulingOff: isOff }),
      ),
    ),
    http.all(`${API}/*`, ({ request }) => {
      const pathname = new URL(request.url).pathname.replace(/\/$/, '');
      if (SCHEDULING_PATHS.test(pathname)) {
        schedulingRequests.push(`${request.method} ${pathname}`);
        if (isOff)
          return HttpResponse.json(
            { error: 'MODULE_OFF', message: SENTENCE },
            { status: 403 },
          );
        return HttpResponse.json({
          state: 'serving',
          stopWouldWait: false,
          prepMinutes: 0,
          wrapUpMinutes: 0,
        });
      }
      if (pathname.endsWith('/summary'))
        return HttpResponse.json({
          leaders: 1,
          volunteers: 2,
          sectors: 0,
          roles: 0,
          rolesWithoutMembers: 0,
        });
      if (pathname.endsWith('/sectors'))
        return HttpResponse.json({ sectors: [] });
      if (pathname.endsWith('/roles')) return HttpResponse.json({ roles: [] });
      if (pathname.endsWith('/members'))
        return HttpResponse.json({
          items: [],
          counts: { total: 0, leaders: 0, volunteers: 0 },
        });
      if (pathname.endsWith('/ministries'))
        return HttpResponse.json({ ministries: [ministry] });
      return HttpResponse.json(ministry);
    }),
  );
});

afterEach(() => queryClient.clear());

const open = (initialPath: string) => renderRoute({ initialPath, queryClient });

const findTabs = async () =>
  within(
    await screen.findByRole('navigation', { name: m.ministry_tabs_label() }),
  )
    .getAllByRole('link')
    .map((link) => link.textContent);

describe('a Ministry page while Scheduling is off', () => {
  it.each([
    [
      'an Admin',
      ADMIN,
      [
        m.ministry_tab_structure(),
        m.ministry_tab_members(),
        m.ministry_tab_settings(),
      ],
    ],
    [
      'its leader',
      LEADER,
      [m.ministry_tab_structure(), m.ministry_tab_members()],
    ],
  ])('keeps the Core tabs and guide steps for %s, and asks Scheduling nothing', async (_, persona, tabs) => {
    caller = persona;
    open(`${PAGE}/operational`);

    expect(await findTabs()).toEqual(tabs);
    expect(
      await screen.findByText(m.ministry_setup_guide_step_roles()),
    ).toBeVisible();
    expect(
      screen.queryByText(m.ministry_setup_guide_step_usual_setup()),
    ).toBeNull();
    expect(
      screen.getByText(m.ministry_workspace_description_scheduling_off()),
    ).toBeVisible();
    expect(screen.queryByText(m.ministry_workspace_description())).toBeNull();
    expect(schedulingRequests).toEqual([]);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([
    ['usual-setup', ADMIN],
    ['usual-setup', LEADER],
    [`usual-setup/${BLOCK_ID}`, LEADER],
    ['event-groups', ADMIN],
    ['event-groups', LEADER],
  ])('shows the off screen inside the page on an old link to %s', async (tab, persona) => {
    caller = persona;
    open(`${PAGE}/${tab}`);

    const heading = await screen.findByRole('heading', {
      level: 2,
      name: m.scheduling_off_title(),
    });
    expect(heading).toHaveFocus();
    const panel = screen.getByRole('region', {
      name: m.scheduling_off_title(),
    });
    // Who may turn it on gets the button here too; the others only Início.
    expect(
      within(panel)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(
      persona === ADMIN
        ? [m.scheduling_off_open_modules(), m.shell_error_go_home()]
        : [m.shell_error_go_home()],
    );
    // The page stays around it, with its own title and tabs.
    expect(
      screen.getByRole('heading', { level: 1, name: 'Louvor' }),
    ).toBeVisible();
    expect(await findTabs()).toContain(m.ministry_tab_members());
    expect(schedulingRequests).toEqual([]);
  });

  it('leaves the Módulos card out of Configurações, and asks Scheduling nothing', async () => {
    open(`${PAGE}/settings`);

    expect(
      await screen.findByRole('heading', { name: m.ministry_archive_title() }),
    ).toBeVisible();
    expect(
      screen.queryByRole('heading', { name: m.ministry_modules_title() }),
    ).toBeNull();
    expect(schedulingRequests).toEqual([]);
  });

  it('drops the Módulos card when it goes off under an open page, with no button left spinning', async () => {
    isOff = false;
    open(`${PAGE}/settings`);
    const toggle = await screen.findByRole('switch', {
      name: m.ministry_module_volunteer_scheduling_name(),
    });
    // The page reads the Module twice; a slow second read lands after the PATCH.
    const READ = `GET /api/v1/ministries/${MINISTRY_ID}/scheduling`;
    await waitFor(() => expect(schedulingRequests).toEqual([READ, READ]));
    isOff = true;

    await userEvent.click(toggle);

    await waitFor(() =>
      expect(
        screen.queryByRole('heading', { name: m.ministry_modules_title() }),
      ).toBeNull(),
    );
    expect(schedulingRequests).toEqual([
      READ,
      READ,
      `PATCH /api/v1/ministries/${MINISTRY_ID}/scheduling`,
    ]);
    expect(
      screen.getByRole('heading', { name: m.ministry_archive_title() }),
    ).toBeVisible();
    expect(await findTabs()).toEqual([
      m.ministry_tab_structure(),
      m.ministry_tab_members(),
      m.ministry_tab_settings(),
    ]);
    expect(
      document.querySelector('[data-slot="spinner"], .animate-spin'),
    ).toBeNull();
    expect(screen.queryByText(SENTENCE)).toBeNull();
  });

  it('keeps both tabs, the guide step and the card while it is on', async () => {
    isOff = false;
    open(`${PAGE}/settings`);

    expect(
      await screen.findByRole('heading', { name: m.ministry_modules_title() }),
    ).toBeVisible();
    expect(await findTabs()).toEqual([
      m.ministry_tab_structure(),
      m.ministry_tab_members(),
      m.ministry_tab_usual_setup(),
      m.ministry_tab_event_groups(),
      m.ministry_tab_settings(),
    ]);
    expect(
      screen.getByText(m.ministry_setup_guide_step_usual_setup()),
    ).toBeVisible();
    expect(screen.getByText(m.ministry_workspace_description())).toBeVisible();
  });
});

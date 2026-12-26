import { m } from '@church/i18n/messages';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FLAGGED_SERVICE,
  MINISTRY_ID,
  NIGHT,
  ROLES,
  SECTORS,
  SERVICE,
  setupOf,
  WELCOME,
  WORSHIP,
} from './usual-setup.fixtures';
import { callerCapabilitiesFixture } from '@/tests/setup/caller-capabilities';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { renderRoute } from '@/tests/setup/render-route';

const getCallerCapabilities = vi.fn();
const listUsualSetup = vi.fn();
const getMinistryScheduling = vi.fn();

vi.mock('@/utils/api-instances', async () => ({
  adminApi: {
    listMinistries: async () => ({ ministries: [WORSHIP] }),
    getMinistry: async () => WORSHIP,
    listSectors: async () => ({ sectors: SECTORS }),
    listMinistryRoles: async () => ({ roles: ROLES }),
    listUsualSetup: (...args: unknown[]) => listUsualSetup(...args),
    getMinistryScheduling: (...args: unknown[]) =>
      getMinistryScheduling(...args),
  },
  callerCapabilitiesApi: {
    getCallerCapabilities: (...args: unknown[]) =>
      getCallerCapabilities(...args),
  },
  activeChurchApi: (await import('@/tests/setup/active-church'))
    .activeChurchApiMock,
}));

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    getSession: vi
      .fn()
      .mockResolvedValue({ data: { user: { id: 'u1' }, session: {} } }),
  },
}));

vi.mock('@/components/app-shell', () => ({
  AppShell: ({ children }: ChildrenProps) => children,
}));

vi.mock('@/components/theme-provider', () => ({
  ThemeProvider: ({ children }: ChildrenProps) => children,
}));

vi.mock('@/components/ui/sonner', () => ({
  Toaster: () => null,
}));

beforeEach(() => {
  vi.clearAllMocks();
  listUsualSetup.mockResolvedValue(setupOf(WELCOME, SERVICE, NIGHT));
  getMinistryScheduling.mockResolvedValue(schedulingPart('serving'));
  getCallerCapabilities.mockResolvedValue(
    callerCapabilitiesFixture({ ledMinistries: 1 }),
  );
});

function schedulingPart(state: 'serving' | 'stopping') {
  return { state, stopWouldWait: true, prepMinutes: 0, wrapUpMinutes: 0 };
}

function renderList() {
  return renderRoute({
    initialPath: `/app/ministries/${MINISTRY_ID}/usual-setup`,
    churchTimezone: 'UTC',
  });
}

function rowsOf(templateName: string) {
  const list = screen.getByTestId('data-table-mobile-list');
  const items = within(list).getAllByRole('listitem');
  let collecting = false;
  const results: string[] = [];
  for (const item of items) {
    const links = within(item).queryAllByRole('link');
    if (!collecting) {
      if (item.textContent?.includes(templateName)) collecting = true;
    } else if (links.length === 0) {
      break;
    } else {
      results.push(links[0].textContent ?? '');
    }
  }
  return results;
}

describe('/app/ministries/$ministryId/usual-setup', () => {
  it('shows a skeleton on first load, then keeps the setup during a refetch', async () => {
    let release: (value: unknown) => void = () => undefined;
    listUsualSetup.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const { queryClient } = renderList();

    const loading = await screen.findByRole('status', {
      name: m.usual_setup_loading(),
    });
    expect(loading).toHaveAttribute('aria-busy', 'true');
    await waitFor(() => {
      expect(loading.querySelector('[data-slot="skeleton"]')).not.toBeNull();
    });

    listUsualSetup.mockReturnValue(new Promise(() => undefined));
    release(setupOf(WELCOME, SERVICE, NIGHT));
    expect(await screen.findByTestId('data-table-mobile-list')).toBeVisible();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();

    void queryClient.invalidateQueries();
    await waitFor(() => expect(listUsualSetup).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId('data-table-mobile-list')).toBeVisible();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it('says a Stopping Ministry enters no new Events, above its setup', async () => {
    getMinistryScheduling.mockResolvedValue(schedulingPart('stopping'));

    renderList();

    const note = await screen.findByRole('note');
    expect(note).toHaveTextContent(
      'Este ministério está encerrando a Escala de voluntários. Ele termina os eventos em que já atua, mas não entra em eventos novos.',
    );
    expect(await screen.findByTestId('data-table-mobile-list')).toBeVisible();
  });

  it('shows no such note while the Ministry serves', async () => {
    renderList();

    expect(await screen.findByTestId('data-table-mobile-list')).toBeVisible();
    await waitFor(() => expect(getMinistryScheduling).toHaveBeenCalled());
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('marks a block whose manual split needs review and explains the whole-block fallback', async () => {
    listUsualSetup.mockResolvedValue(setupOf(WELCOME, FLAGGED_SERVICE));

    renderList();

    const list = await screen.findByTestId('data-table-mobile-list');
    const link = within(list).getByRole('link', { name: /^Service/ });
    const row = link.textContent;
    expect(row).toContain(m.usual_setup_needs_review());
    expect(row).toContain(m.usual_setup_review_fallback());
    // The phone link is announced with everything it shows, not its label alone.
    expect(link).toHaveAccessibleName(
      expect.stringContaining(m.usual_setup_review_fallback()),
    );
    expect(
      within(list).getAllByText(m.usual_setup_needs_review()),
    ).toHaveLength(1);
  });

  it('groups blocks by template with weekday, time and a served or Not served summary', async () => {
    renderList();

    await screen.findByTestId('data-table-mobile-list');
    expect(listUsualSetup).toHaveBeenCalledWith(MINISTRY_ID);
    expect(rowsOf('Sunday')).toEqual([
      `Welcome09:00–10:00${m.usual_setup_not_served()}`,
      `Service10:00–12:00${m.usual_setup_shift_count_one()} · ${m.usual_setup_people_count_other({ count: 3 })}`,
    ]);
    expect(rowsOf('Vigil')).toEqual([
      `Night22:00–02:00 (${m.usual_setup_next_day()})${m.usual_setup_not_served()}`,
    ]);
  });

  it('keeps one group per template when its blocks arrive apart', async () => {
    listUsualSetup.mockResolvedValue(setupOf(WELCOME, NIGHT, SERVICE));
    renderList();

    await screen.findByTestId('data-table-mobile-list');
    expect(
      screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent),
    ).toEqual(['Sunday · Domingo', 'Vigil · Sábado']);
    expect(rowsOf('Sunday')).toEqual([
      `Welcome09:00–10:00${m.usual_setup_not_served()}`,
      `Service10:00–12:00${m.usual_setup_shift_count_one()} · ${m.usual_setup_people_count_other({ count: 3 })}`,
    ]);
    expect(rowsOf('Vigil')).toEqual([
      `Night22:00–02:00 (${m.usual_setup_next_day()})${m.usual_setup_not_served()}`,
    ]);
  });

  it('renders one table with one header and group rows spanning every column', async () => {
    renderList();

    await screen.findByTestId('data-table-mobile-list');
    const table = screen.getByRole('grid', {
      name: m.usual_setup_list_label(),
    });
    expect(screen.getAllByRole('grid')).toHaveLength(1);
    expect(within(table).getAllByRole('columnheader')).toHaveLength(4);
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => row.querySelectorAll('td').length)).toEqual([
      1, 4, 4, 1, 4,
    ]);
    expect(rows[0]).toHaveTextContent('Sunday · Domingo');
    expect(rows[1]).toHaveTextContent('Welcome');
    expect(rows[2]).toHaveTextContent('Service');
    expect(rows[3]).toHaveTextContent('Vigil · Sábado');
    expect(rows[4]).toHaveTextContent('Night');
  });

  it('counts people across every Shift, singular when one', async () => {
    listUsualSetup.mockResolvedValue(
      setupOf({
        ...SERVICE,
        entry: {
          serves: true,
          shiftSplit: { kind: 'equal', count: 2 },
          headcounts: [
            {
              shiftIndex: 1,
              sectorId: 'sector-stage',
              roleId: 'role-singer',
              peopleNeeded: 1,
            },
          ],
        },
      }),
    );

    renderList();

    const list = await screen.findByTestId('data-table-mobile-list');
    expect(
      within(list).getByText(
        `${m.usual_setup_shift_count_other({ count: 2 })} · ${m.usual_setup_people_count_one()}`,
      ),
    ).toBeVisible();
  });

  it('opens a block on its own nested page', async () => {
    const user = userEvent.setup();
    renderList();

    const list = await screen.findByTestId('data-table-mobile-list');
    await user.click(within(list).getByRole('link', { name: /^Welcome/ }));

    expect(
      await screen.findByRole('heading', { name: 'Sunday · Welcome' }),
    ).toBeVisible();
  });

  it('shows a retryable error instead of an empty list when loading fails', async () => {
    const user = userEvent.setup();
    listUsualSetup.mockRejectedValueOnce(new Error('offline'));
    renderList();

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText(m.usual_setup_load_failed())).toBeVisible();
    expect(screen.queryByText(m.usual_setup_not_served())).toBeNull();
    await user.click(
      within(alert).getByRole('button', { name: m.usual_setup_retry() }),
    );

    expect(await screen.findByTestId('data-table-mobile-list')).toBeVisible();
  });

  it('links a ChurchAdmin to Event templates when there are none', async () => {
    getCallerCapabilities.mockResolvedValue(
      callerCapabilitiesFixture({ isChurchAdmin: true }),
    );
    listUsualSetup.mockResolvedValue(setupOf());

    renderList();

    expect(await screen.findByText(m.usual_setup_no_templates())).toBeVisible();
    expect(
      screen.getByRole('link', { name: m.usual_setup_open_event_templates() }),
    ).toHaveAttribute('href', '/app/event-templates');
  });

  it('explains the missing templates to a leader without a management shortcut', async () => {
    listUsualSetup.mockResolvedValue(setupOf());

    renderList();

    expect(
      await screen.findByText(m.usual_setup_no_templates_leader()),
    ).toBeVisible();
    expect(
      screen.queryByRole('link', {
        name: m.usual_setup_open_event_templates(),
      }),
    ).toBeNull();
  });
});

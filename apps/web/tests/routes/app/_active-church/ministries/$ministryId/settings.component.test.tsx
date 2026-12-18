import { m } from '@church/i18n/messages';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { schedulingMinistryModule } from '@/features/scheduling/utils/ministry-sections';
import { callerCapabilitiesFixture } from '@/tests/setup/caller-capabilities';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { renderRoute } from '@/tests/setup/render-route';

const MINISTRY_ID = '33333333-3333-4333-8333-333333333331';

const getCallerCapabilities = vi.fn();
const getMinistryScheduling = vi.fn();
const updateMinistryScheduling = vi.fn();

vi.mock('@/utils/api-instances', async () => ({
  adminApi: {
    listMinistries: async () => ({ ministries: [] }),
    getMinistry: async () => ({
      id: MINISTRY_ID,
      churchId: 'church-1',
      name: 'Worship',
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    }),
    getMinistrySummary: async () => ({
      leaders: 0,
      volunteers: 0,
      sectors: 0,
      roles: 0,
      rolesWithoutMembers: 0,
    }),
    listSectors: async () => ({ sectors: [] }),
    listMinistryRoles: async () => ({ roles: [] }),
    getMinistryScheduling: (...args: unknown[]) =>
      getMinistryScheduling(...args),
    updateMinistryScheduling: (...args: unknown[]) =>
      updateMinistryScheduling(...args),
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

type State = 'serving' | 'stopping' | 'stopped';

/** The server's part of one Ministry, changed by the PATCH as the server does. */
let part: { state: State; stopWouldWait: boolean };

const answer = () => ({ ...part, prepMinutes: 0, wrapUpMinutes: 0 });

beforeEach(() => {
  vi.clearAllMocks();
  part = { state: 'serving', stopWouldWait: false };
  getCallerCapabilities.mockResolvedValue(
    callerCapabilitiesFixture({ isChurchAdmin: true }),
  );
  getMinistryScheduling.mockImplementation(async () => answer());
  updateMinistryScheduling.mockImplementation(
    async (_ministryId: string, { serving }: { serving: boolean }) => {
      const stopped = part.stopWouldWait ? 'stopping' : 'stopped';
      part = { ...part, state: serving ? 'serving' : stopped };
      return answer();
    },
  );
});

/** Opens Configurações and answers the Módulos card. */
async function openCard() {
  renderRoute({
    initialPath: `/app/ministries/${MINISTRY_ID}/settings`,
    churchTimezone: 'UTC',
  });
  const card = (
    await screen.findByRole('heading', { name: m.ministry_modules_title() })
  ).closest('section') as HTMLElement;
  return within(card);
}

type Card = Awaited<ReturnType<typeof openCard>>;

const findSwitch = (card: Card) =>
  card.findByRole('switch', {
    name: m.ministry_module_volunteer_scheduling_name(),
  });

const cancelStop = () => ({ name: m.ministry_module_cancel_stop() });

const tabNames = () =>
  within(screen.getByRole('navigation', { name: m.ministry_tabs_label() }))
    .getAllByRole('link')
    .map((link) => link.textContent);

describe('the Módulos card in Configurações', () => {
  it('sits between the name and Arquivar, with the Scheduling row on', async () => {
    const card = await openCard();

    const toggle = await findSwitch(card);
    expect(toggle).toBeChecked();
    expect(toggle).toBeEnabled();
    expect(toggle).toHaveAccessibleDescription(
      m.ministry_module_volunteer_scheduling_description(),
    );
    expect(card.queryByText(m.ministry_module_stopping())).toBeNull();
    expect(card.queryByRole('button', cancelStop())).toBeNull();
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent),
    ).toEqual([
      m.ministry_settings_name_title(),
      m.ministry_modules_title(),
      m.ministry_archive_title(),
    ]);
  });

  it('switches off at once with no work under way, and on again', async () => {
    const user = userEvent.setup();
    const card = await openCard();

    await user.click(await findSwitch(card));

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(updateMinistryScheduling).toHaveBeenCalledExactlyOnceWith(
      MINISTRY_ID,
      { serving: false },
    );
    await waitFor(() =>
      expect(tabNames()).not.toContain(m.ministry_tab_usual_setup()),
    );
    expect(await findSwitch(card)).not.toBeChecked();
    expect(card.queryByText(m.ministry_module_stopping())).toBeNull();

    await user.click(await findSwitch(card));

    await waitFor(() =>
      expect(tabNames()).toContain(m.ministry_tab_usual_setup()),
    );
    expect(updateMinistryScheduling).toHaveBeenLastCalledWith(MINISTRY_ID, {
      serving: true,
    });
    expect(await findSwitch(card)).toBeChecked();
  });

  it('confirms before stopping a Ministry with work under way', async () => {
    part.stopWouldWait = true;
    const user = userEvent.setup();
    const card = await openCard();

    await user.click(await findSwitch(card));
    const dialog = within(await screen.findByRole('alertdialog'));
    expect(
      dialog.getByText(
        m.ministry_module_volunteer_scheduling_stop_description(),
      ),
    ).toBeVisible();
    await user.click(
      dialog.getByRole('button', { name: m.ministries_cancel() }),
    );
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(updateMinistryScheduling).not.toHaveBeenCalled();
    expect(await findSwitch(card)).toBeChecked();

    await user.click(await findSwitch(card));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: m.ministry_module_volunteer_scheduling_stop_confirm(),
      }),
    );

    expect(await card.findByText(m.ministry_module_stopping())).toBeVisible();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(updateMinistryScheduling).toHaveBeenCalledExactlyOnceWith(
      MINISTRY_ID,
      { serving: false },
    );
    expect(await findSwitch(card)).not.toBeChecked();
    expect(tabNames()).toContain(m.ministry_tab_usual_setup());
  });

  it('serves again after Cancelar encerramento, with the focus kept in the row', async () => {
    part = { state: 'stopping', stopWouldWait: true };
    const user = userEvent.setup();
    const card = await openCard();

    expect(await card.findByText(m.ministry_module_stopping())).toBeVisible();
    await user.click(card.getByRole('button', cancelStop()));

    await waitFor(() =>
      expect(card.queryByText(m.ministry_module_stopping())).toBeNull(),
    );
    expect(updateMinistryScheduling).toHaveBeenCalledExactlyOnceWith(
      MINISTRY_ID,
      { serving: true },
    );
    const toggle = await findSwitch(card);
    expect(toggle).toBeChecked();
    expect(toggle).toHaveFocus();
  });

  it.each<State>([
    'serving',
    'stopping',
    'stopped',
  ])("can't be changed without the permission (%s)", async (state) => {
    part = { state, stopWouldWait: state === 'stopping' };
    const admin = callerCapabilitiesFixture({ isChurchAdmin: true });
    getCallerCapabilities.mockResolvedValue({
      ...admin,
      rules: {
        ...admin.rules,
        held: admin.rules?.held.filter(
          ({ permission }) =>
            permission !== 'scheduling:ministry-settings.change',
        ),
      },
    });
    const card = await openCard();

    expect(await findSwitch(card)).toHaveAttribute('aria-disabled', 'true');
    expect(card.queryByRole('button', cancelStop())).toBeNull();
  });

  it('leaves the card out while no Module is on', async () => {
    const isOn = vi
      .spyOn(schedulingMinistryModule, 'isOn')
      .mockReturnValue(false);
    renderRoute({
      initialPath: `/app/ministries/${MINISTRY_ID}/settings`,
      churchTimezone: 'UTC',
    });

    expect(
      await screen.findByRole('heading', { name: m.ministry_archive_title() }),
    ).toBeVisible();
    expect(
      screen.queryByRole('heading', { name: m.ministry_modules_title() }),
    ).toBeNull();
    isOn.mockRestore();
  });

  it('says a change could not be saved and keeps the saved state', async () => {
    updateMinistryScheduling.mockRejectedValue(new Error('offline'));
    const user = userEvent.setup();
    const card = await openCard();

    await user.click(await findSwitch(card));

    expect(await card.findByRole('alert')).toHaveTextContent(
      m.ministry_module_volunteer_scheduling_save_failed(),
    );
    expect(await findSwitch(card)).toBeChecked();
  });

  it('offers a retry when the state could not be read', async () => {
    getMinistryScheduling.mockRejectedValue(new Error('offline'));
    const user = userEvent.setup();
    const card = await openCard();

    expect(await card.findByRole('alert')).toHaveTextContent(
      m.ministry_module_volunteer_scheduling_load_failed(),
    );
    expect(card.queryByRole('switch')).toBeNull();

    getMinistryScheduling.mockImplementation(async () => answer());
    await user.click(card.getByRole('button', { name: m.common_retry() }));
    expect(await findSwitch(card)).toBeChecked();
  });
});

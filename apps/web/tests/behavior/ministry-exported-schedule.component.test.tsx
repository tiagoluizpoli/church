import { m } from '@church/i18n/messages';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  GetEventGroups200,
  SaveEventGroupsBody,
} from '@/infrastructure/api/churchAPI.schemas';
import {
  MINISTRY_ID,
  ROLES,
  SECTORS,
  setupOf,
  WORSHIP,
} from '@/tests/routes/app/_active-church/ministries/$ministryId/settings/usual-setup.fixtures';
import { callerCapabilitiesFixture } from '@/tests/setup/caller-capabilities';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { renderRoute } from '@/tests/setup/render-route';

const getCallerCapabilities = vi.fn();
const getEventGroups = vi.fn();
const saveEventGroups = vi.fn();
const toastSuccess = vi.fn();

vi.mock('sonner', () => ({
  toast: { success: (...args: unknown[]) => toastSuccess(...args) },
}));

vi.mock('@/utils/api-instances', async () => ({
  adminApi: {
    listMinistries: async () => ({ ministries: [WORSHIP] }),
    getMinistry: async () => WORSHIP,
    listSectors: async () => ({ sectors: SECTORS }),
    listMinistryRoles: async () => ({ roles: ROLES }),
    getMinistryScheduling: async () => ({
      state: 'serving',
      stopWouldWait: false,
      prepMinutes: 0,
      wrapUpMinutes: 0,
    }),
    listUsualSetup: async () => setupOf(),
    getEventGroups: (...args: unknown[]) => getEventGroups(...args),
    saveEventGroups: (...args: unknown[]) => saveEventGroups(...args),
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

const SUNDAY = { id: 'template-sunday', name: 'Culto de Domingo' };
const WEDNESDAY = { id: 'template-wednesday', name: 'Culto de Quarta' };
const SUPPER = { id: 'template-supper', name: 'Santa Ceia' };
const TEMPLATES = [SUNDAY, WEDNESDAY, SUPPER];

const GROUPED: GetEventGroups200 = {
  groups: [
    { name: 'Domingos', templates: [SUNDAY, SUPPER] },
    { name: 'Quartas', templates: [WEDNESDAY] },
  ],
  catchAllName: null,
  templates: TEMPLATES,
};

beforeEach(() => {
  vi.clearAllMocks();
  getCallerCapabilities.mockResolvedValue(
    callerCapabilitiesFixture({ ledMinistryIds: [MINISTRY_ID] }),
  );
  getEventGroups.mockResolvedValue(GROUPED);
  saveEventGroups.mockImplementation(
    async (_ministryId: string, body: SaveEventGroupsBody) => ({
      groups: body.groups.map((group) => ({
        name: group.name,
        templates: TEMPLATES.filter((template) =>
          group.templateIds.includes(template.id),
        ),
      })),
      catchAllName: body.catchAllName,
      templates: TEMPLATES,
    }),
  );
});

function renderTab(search = '') {
  return renderRoute({
    initialPath: `/app/ministries/${MINISTRY_ID}/settings/scheduling${search}`,
    churchTimezone: 'UTC',
  });
}

/** Each group card's heading, in page order; the catch-all comes last. */
async function groupNames() {
  const groups = await screen.findAllByRole('group', { name: /./ });
  return groups.map((group) => group.getAttribute('aria-label'));
}

function groupCard(name: string) {
  return screen.getByRole('group', { name });
}

async function save() {
  await userEvent.click(
    screen.getByRole('button', { name: m.event_groups_save() }),
  );
}

describe('the exported Schedule in /app/ministries/$ministryId/settings/scheduling', () => {
  it('offers "Tentar novamente" when the groups fail to load', async () => {
    getEventGroups.mockRejectedValueOnce(new Error('offline'));
    renderTab();

    const alert = await screen.findByTestId('event-groups-load-error');
    expect(alert).toHaveTextContent(m.event_groups_load_failed());
    await userEvent.click(
      within(alert).getByRole('button', { name: m.event_templates_retry() }),
    );

    expect(await groupNames()).toContain('Domingos');
  });

  it('shows the groups in order with the catch-all fixed last, renamable and not deletable', async () => {
    renderTab();

    expect(await groupNames()).toEqual([
      'Domingos',
      'Quartas',
      m.event_groups_catch_all_title(),
    ]);
    const catchAll = groupCard(m.event_groups_catch_all_title());
    expect(
      within(catchAll).getByRole('textbox', {
        name: m.event_groups_catch_all_name_label(),
      }),
    ).toHaveAttribute('placeholder', m.export_catch_all_default());
    expect(within(catchAll).queryByRole('button')).toBeNull();
    expect(
      within(groupCard('Domingos'))
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Culto de Domingo', 'Santa Ceia']);
  });

  it('starts on one plain list when the Ministry has no groups', async () => {
    getEventGroups.mockResolvedValue({
      groups: [],
      catchAllName: null,
      templates: TEMPLATES,
    });
    renderTab();

    expect(
      await screen.findByRole('radio', { name: m.event_groups_mode_single() }),
    ).toBeChecked();
    expect(screen.queryByRole('group', { name: /./ })).toBeNull();

    await userEvent.click(
      screen.getByRole('radio', { name: m.event_groups_mode_split() }),
    );
    await userEvent.clear(
      screen.getByRole('textbox', { name: m.event_groups_group_name_label() }),
    );
    await userEvent.type(
      screen.getByRole('textbox', { name: m.event_groups_group_name_label() }),
      'Domingos',
    );
    await userEvent.click(
      within(groupCard('Domingos')).getByRole('combobox', {
        name: m.event_groups_add_template(),
      }),
    );
    await userEvent.click(
      await screen.findByRole('option', { name: SUNDAY.name }),
    );
    await save();

    await waitFor(() =>
      expect(saveEventGroups).toHaveBeenCalledExactlyOnceWith(MINISTRY_ID, {
        groups: [{ name: 'Domingos', templateIds: [SUNDAY.id] }],
        catchAllName: null,
      }),
    );
    expect(toastSuccess).toHaveBeenCalledWith(m.event_groups_saved());
  });

  it('adds templates one after another, the list opening under its button each time', async () => {
    getEventGroups.mockResolvedValue({
      groups: [],
      catchAllName: null,
      templates: TEMPLATES,
    });
    renderTab();
    await userEvent.click(
      await screen.findByRole('radio', { name: m.event_groups_mode_split() }),
    );
    const add = screen.getByRole('combobox', {
      name: m.event_groups_add_template(),
    });
    const card = add.closest('fieldset') as HTMLElement;

    for (const template of [SUNDAY, SUPPER]) {
      await userEvent.click(add);
      const option = await screen.findByRole('option', { name: template.name });
      // Not lined up on the last pick, which the list has just dropped.
      expect(option.closest('[data-slot="select-content"]')).toHaveAttribute(
        'data-align-trigger',
        'false',
      );
      await userEvent.click(option);
      await waitFor(() =>
        expect(screen.queryByRole('listbox')).not.toBeInTheDocument(),
      );
    }

    expect(
      within(card)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([SUNDAY.name, SUPPER.name]);
  });

  it('moves a template out of its old group when added to another', async () => {
    renderTab();
    await groupNames();

    await userEvent.click(
      within(groupCard('Quartas')).getByRole('combobox', {
        name: m.event_groups_add_template(),
      }),
    );
    await userEvent.click(
      await screen.findByRole('option', {
        name: m.event_groups_template_moves({
          template: SUPPER.name,
          group: 'Domingos',
        }),
      }),
    );

    expect(
      within(groupCard('Domingos'))
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Culto de Domingo']);
    expect(
      within(groupCard('Quartas'))
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Culto de Quarta', 'Santa Ceia']);
    await save();
    await waitFor(() =>
      expect(saveEventGroups).toHaveBeenCalledExactlyOnceWith(MINISTRY_ID, {
        groups: [
          { name: 'Domingos', templateIds: [SUNDAY.id] },
          { name: 'Quartas', templateIds: [WEDNESDAY.id, SUPPER.id] },
        ],
        catchAllName: null,
      }),
    );
  });

  it('renames, reorders, removes templates and deletes groups, keeping the catch-all last', async () => {
    renderTab();
    await groupNames();

    await userEvent.click(
      screen.getByRole('button', {
        name: m.event_groups_move_up({ group: 'Quartas' }),
      }),
    );
    expect(await groupNames()).toEqual([
      'Quartas',
      'Domingos',
      m.event_groups_catch_all_title(),
    ]);
    await userEvent.click(
      screen.getByRole('button', {
        name: m.event_groups_remove_template({
          template: SUPPER.name,
          group: 'Domingos',
        }),
      }),
    );
    await userEvent.click(
      screen.getByRole('button', {
        name: m.event_groups_delete_group({ group: 'Quartas' }),
      }),
    );
    await userEvent.type(
      screen.getByRole('textbox', {
        name: m.event_groups_catch_all_name_label(),
      }),
      'Especiais',
    );
    expect(await groupNames()).toEqual([
      'Domingos',
      m.event_groups_catch_all_title(),
    ]);
    await save();

    await waitFor(() =>
      expect(saveEventGroups).toHaveBeenCalledExactlyOnceWith(MINISTRY_ID, {
        groups: [{ name: 'Domingos', templateIds: [SUNDAY.id] }],
        catchAllName: 'Especiais',
      }),
    );
  });

  it('asks before one plain list deletes the saved groups, then saves an empty list', async () => {
    renderTab();
    await groupNames();

    await userEvent.click(
      screen.getByRole('radio', { name: m.event_groups_mode_single() }),
    );
    expect(screen.queryByRole('group', { name: /./ })).toBeNull();
    await save();

    const confirm = await screen.findByRole('alertdialog', {
      name: m.event_groups_clear_title(),
    });
    expect(saveEventGroups).not.toHaveBeenCalled();
    await userEvent.click(
      within(confirm).getByRole('button', {
        name: m.event_groups_clear_confirm(),
      }),
    );

    await waitFor(() =>
      expect(saveEventGroups).toHaveBeenCalledExactlyOnceWith(MINISTRY_ID, {
        groups: [],
        catchAllName: null,
      }),
    );
  });

  it('saves a split with every group emptied as one plain list, asking first', async () => {
    renderTab();
    await groupNames();
    for (const [template, group] of [
      [SUNDAY, 'Domingos'],
      [SUPPER, 'Domingos'],
      [WEDNESDAY, 'Quartas'],
    ] as const) {
      await userEvent.click(
        screen.getByRole('button', {
          name: m.event_groups_remove_template({
            template: template.name,
            group,
          }),
        }),
      );
    }
    await save();

    const confirm = await screen.findByRole('alertdialog', {
      name: m.event_groups_clear_title(),
    });
    expect(saveEventGroups).not.toHaveBeenCalled();
    await userEvent.click(
      within(confirm).getByRole('button', {
        name: m.event_groups_clear_confirm(),
      }),
    );

    await waitFor(() =>
      expect(saveEventGroups).toHaveBeenCalledExactlyOnceWith(MINISTRY_ID, {
        groups: [],
        catchAllName: null,
      }),
    );
    expect(
      await screen.findByRole('radio', { name: m.event_groups_mode_single() }),
    ).toBeChecked();
  });

  it('asks for a name before saving a nameless group', async () => {
    renderTab();
    await groupNames();

    await userEvent.clear(
      within(groupCard('Quartas')).getByRole('textbox', {
        name: m.event_groups_group_name_label(),
      }),
    );
    await save();

    expect(
      await screen.findByText(m.event_groups_name_required()),
    ).toBeVisible();
    expect(saveEventGroups).not.toHaveBeenCalled();
  });

  it('links back to the Schedule it came from, reopening the export', async () => {
    const { router } = renderTab('?cycleId=cycle-1');

    const back = await screen.findByRole('link', {
      name: m.event_groups_back_to_schedule(),
    });
    expect(back).toHaveAttribute(
      'href',
      `/app/schedules/${MINISTRY_ID}/cycle-1/assign?export=true`,
    );
    expect(router.state.location.pathname).toContain('settings/scheduling');
  });

  it('asks before leaving with unsaved changes, and stays on Continuar editando', async () => {
    const { router } = renderTab('?cycleId=cycle-1');
    await groupNames();
    const name = within(groupCard('Quartas')).getByRole('textbox', {
      name: m.event_groups_group_name_label(),
    });
    await userEvent.type(name, ' e sextas');

    await userEvent.click(
      screen.getByRole('link', { name: m.event_groups_back_to_schedule() }),
    );
    const leave = await screen.findByRole('alertdialog', {
      name: m.leave_guard_title(),
    });
    await userEvent.click(
      within(leave).getByRole('button', {
        name: m.leave_guard_stay(),
      }),
    );

    expect(router.state.location.pathname).toContain('settings/scheduling');
    expect(name).toHaveValue('Quartas e sextas');
  });

  it('leaves without asking when nothing changed', async () => {
    const { router } = renderTab('?cycleId=cycle-1');
    await groupNames();

    await userEvent.click(
      screen.getByRole('link', { name: m.event_groups_back_to_schedule() }),
    );

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/app/schedules/${MINISTRY_ID}/cycle-1/assign`,
      ),
    );
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('drops a template deleted elsewhere, with no unsaved changes, and saves', async () => {
    const { queryClient, router } = renderTab();
    await groupNames();
    await router.navigate({
      to: '/app/ministries/$ministryId/operational',
      params: { ministryId: MINISTRY_ID },
    });
    // Santa Ceia is deleted while the tab is closed; the cache still holds it.
    getEventGroups.mockResolvedValue({
      ...GROUPED,
      groups: [
        { name: 'Domingos', templates: [SUNDAY] },
        { name: 'Quartas', templates: [WEDNESDAY] },
      ],
      templates: [SUNDAY, WEDNESDAY],
    });
    await queryClient.invalidateQueries({ queryKey: ['ministries'] });

    await router.navigate({
      to: '/app/ministries/$ministryId/settings/scheduling',
      params: { ministryId: MINISTRY_ID },
    });
    const domingos = groupCard((await groupNames())[0] ?? '');
    await waitFor(() =>
      expect(
        within(domingos)
          .getAllByRole('listitem')
          .map((item) => item.textContent),
      ).toEqual([SUNDAY.name]),
    );
    // Nothing unsaved: leaving does not ask.
    await router.navigate({
      to: '/app/ministries/$ministryId/operational',
      params: { ministryId: MINISTRY_ID },
    });
    expect(router.state.location.pathname).toContain('operational');
    expect(screen.queryByRole('alertdialog')).toBeNull();

    await router.navigate({
      to: '/app/ministries/$ministryId/settings/scheduling',
      params: { ministryId: MINISTRY_ID },
    });
    await groupNames();
    // Nothing to save until something changes.
    await save();
    expect(saveEventGroups).not.toHaveBeenCalled();
    await userEvent.type(
      screen.getByRole('textbox', {
        name: m.event_groups_catch_all_name_label(),
      }),
      'Especiais',
    );
    await save();

    await waitFor(() =>
      expect(saveEventGroups).toHaveBeenCalledWith(MINISTRY_ID, {
        groups: [
          { name: 'Domingos', templateIds: [SUNDAY.id] },
          { name: 'Quartas', templateIds: [WEDNESDAY.id] },
        ],
        catchAllName: 'Especiais',
      }),
    );
  });

  it('keeps unsaved edits when a template in them is deleted, dropping only it', async () => {
    const { queryClient } = renderTab();
    await groupNames();
    const name = within(groupCard('Quartas')).getByLabelText(
      m.event_groups_group_name_label(),
    );
    await userEvent.clear(name);
    await userEvent.type(name, 'Quartas e sextas');
    getEventGroups.mockResolvedValue({
      ...GROUPED,
      groups: [
        { name: 'Domingos', templates: [SUNDAY] },
        { name: 'Quartas', templates: [WEDNESDAY] },
      ],
      templates: [SUNDAY, WEDNESDAY],
    });

    await queryClient.invalidateQueries({ queryKey: ['ministries'] });

    await waitFor(() =>
      expect(
        within(groupCard('Domingos'))
          .getAllByRole('listitem')
          .map((item) => item.textContent),
      ).toEqual([SUNDAY.name]),
    );
    expect(groupCard('Quartas e sextas')).toBeInTheDocument();
  });

  it('has no back link when opened from the Ministry page', async () => {
    renderTab();
    await groupNames();
    expect(
      screen.queryByRole('link', { name: m.event_groups_back_to_schedule() }),
    ).toBeNull();
  });
});

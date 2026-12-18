import { m } from '@church/i18n/messages';
import { act, screen, waitFor, within } from '@testing-library/react';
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

interface Part {
  state: State;
  stopWouldWait: boolean;
  prepMinutes?: number;
  wrapUpMinutes?: number;
}

interface PatchBody {
  serving?: boolean;
  prepMinutes?: number;
  wrapUpMinutes?: number;
}

/** The server's part of one Ministry, changed by the PATCH as the server does. */
let part: Part;

const answer = () => ({ prepMinutes: 0, wrapUpMinutes: 0, ...part });

beforeEach(() => {
  vi.clearAllMocks();
  part = { state: 'serving', stopWouldWait: false };
  getCallerCapabilities.mockResolvedValue(
    callerCapabilitiesFixture({ isChurchAdmin: true }),
  );
  getMinistryScheduling.mockImplementation(async () => answer());
  updateMinistryScheduling.mockImplementation(
    async (_ministryId: string, { serving, ...minutes }: PatchBody) => {
      const stopped = part.stopWouldWait ? 'stopping' : 'stopped';
      const state =
        serving === undefined ? part.state : serving ? 'serving' : stopped;
      part = { ...part, ...minutes, state };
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

describe('Prep and Wrap-up time in the Scheduling row', () => {
  /** Opens Configurações and gives the Módulos card with the route's cache. */
  async function openCardWithCache() {
    const { queryClient } = renderRoute({
      initialPath: `/app/ministries/${MINISTRY_ID}/settings`,
      churchTimezone: 'UTC',
    });
    const card = (
      await screen.findByRole('heading', { name: m.ministry_modules_title() })
    ).closest('section') as HTMLElement;
    return { card: within(card), queryClient };
  }

  const prepName = () => ({ name: m.ministry_module_prep_minutes_label() });
  const wrapUpName = () => ({
    name: m.ministry_module_wrap_up_minutes_label(),
  });
  const saveName = () => ({ name: m.ministry_settings_save() });
  const invalid = () => m.ministry_module_minutes_invalid({ max: 240 });

  const findPrep = (card: Card) => card.findByRole('textbox', prepName());
  const findWrapUp = (card: Card) => card.findByRole('textbox', wrapUpName());

  async function typeInto(field: HTMLElement, value: string) {
    const user = userEvent.setup();
    await user.clear(field);
    if (value) await user.type(field, value);
    return user;
  }

  it('shows both minutes as saved, each with its one-line hint', async () => {
    part = { state: 'serving', stopWouldWait: false, prepMinutes: 30 };
    const card = await openCard();

    const prep = await findPrep(card);
    const wrapUp = await findWrapUp(card);
    expect(prep).toHaveValue('30');
    expect(wrapUp).toHaveValue('0');
    expect(prep).toHaveAccessibleDescription(
      m.ministry_module_prep_minutes_hint(),
    );
    expect(wrapUp).toHaveAccessibleDescription(
      m.ministry_module_wrap_up_minutes_hint(),
    );
    expect(card.getByRole('button', saveName())).toBeVisible();
  });

  it('keeps the fields while Encerrando, apart from the badge', async () => {
    part = { state: 'stopping', stopWouldWait: true, wrapUpMinutes: 15 };
    const card = await openCard();

    const badge = await card.findByText(m.ministry_module_stopping());
    expect(await findWrapUp(card)).toHaveValue('15');
    const badgeLine = badge.closest('div') as HTMLElement;
    expect(badgeLine).not.toHaveTextContent(
      m.ministry_module_wrap_up_minutes_label(),
    );
    expect(badgeLine).not.toHaveTextContent(
      m.ministry_module_wrap_up_minutes_hint(),
    );
  });

  it('hides the fields and Save once stopped', async () => {
    part = { state: 'stopped', stopWouldWait: false };
    const card = await openCard();

    expect(await findSwitch(card)).not.toBeChecked();
    expect(card.queryByRole('textbox', prepName())).toBeNull();
    expect(card.queryByRole('textbox', wrapUpName())).toBeNull();
    expect(card.queryByRole('button', saveName())).toBeNull();
  });

  it('saves both minutes with Save, sending only the minutes', async () => {
    const card = await openCard();

    const user = await typeInto(await findPrep(card), '30');
    await typeInto(await findWrapUp(card), '15');
    await user.click(card.getByRole('button', saveName()));

    await waitFor(() =>
      expect(updateMinistryScheduling).toHaveBeenCalledExactlyOnceWith(
        MINISTRY_ID,
        { prepMinutes: 30, wrapUpMinutes: 15 },
      ),
    );
    await waitFor(() =>
      expect(card.getByRole('button', saveName())).toBeDisabled(),
    );
    expect(await findPrep(card)).toHaveValue('30');
    expect(await findWrapUp(card)).toHaveValue('15');
  });

  it.each(['0', '240'])('accepts %s', async (value) => {
    part = { state: 'serving', stopWouldWait: false, prepMinutes: 10 };
    const card = await openCard();

    const user = await typeInto(await findPrep(card), value);
    await user.click(card.getByRole('button', saveName()));

    await waitFor(() =>
      expect(updateMinistryScheduling).toHaveBeenCalledExactlyOnceWith(
        MINISTRY_ID,
        { prepMinutes: Number(value), wrapUpMinutes: 0 },
      ),
    );
  });

  it.each([
    ['empty', ''],
    ['not a whole number', '1.5'],
    ['not a number', 'abc'],
    ['below 0', '-1'],
    ['above 240', '241'],
  ])('refuses a value that is %s at the field, before sending', async (_why, value) => {
    const card = await openCard();

    const wrapUp = await findWrapUp(card);
    const user = await typeInto(wrapUp, value);
    await user.click(card.getByRole('button', saveName()));

    expect(wrapUp).toHaveAccessibleDescription(invalid());
    expect(wrapUp).toHaveAttribute('aria-invalid', 'true');
    expect(await findPrep(card)).not.toHaveAttribute('aria-invalid');
    expect(updateMinistryScheduling).not.toHaveBeenCalled();

    await typeInto(wrapUp, '20');
    expect(wrapUp).toHaveAccessibleDescription(
      m.ministry_module_wrap_up_minutes_hint(),
    );
  });

  it('never saves a draft when switching off, and drops it once stopped', async () => {
    const card = await openCard();

    const user = await typeInto(await findPrep(card), '30');
    await user.click(await findSwitch(card));

    await waitFor(() =>
      expect(card.queryByRole('textbox', prepName())).toBeNull(),
    );
    expect(updateMinistryScheduling).toHaveBeenCalledExactlyOnceWith(
      MINISTRY_ID,
      { serving: false },
    );

    await user.click(await findSwitch(card));

    expect(await findPrep(card)).toHaveValue('0');
    expect(updateMinistryScheduling).toHaveBeenLastCalledWith(MINISTRY_ID, {
      serving: true,
    });
    expect(updateMinistryScheduling).toHaveBeenCalledTimes(2);
  });

  it('keeps the draft unsaved through a confirmed stop, while Encerrando', async () => {
    part.stopWouldWait = true;
    const card = await openCard();

    const user = await typeInto(await findPrep(card), '30');
    await user.click(await findSwitch(card));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: m.ministry_module_volunteer_scheduling_stop_confirm(),
      }),
    );

    expect(await card.findByText(m.ministry_module_stopping())).toBeVisible();
    expect(updateMinistryScheduling).toHaveBeenCalledExactlyOnceWith(
      MINISTRY_ID,
      { serving: false },
    );
    expect(await findPrep(card)).toHaveValue('30');
    expect(card.getByRole('button', saveName())).toBeEnabled();
  });

  it('keeps what is typed through Cancelar encerramento, without saving it', async () => {
    part = { state: 'stopping', stopWouldWait: true };
    const card = await openCard();

    const user = await typeInto(await findPrep(card), '45');
    await user.click(card.getByRole('button', cancelStop()));

    await waitFor(() =>
      expect(card.queryByText(m.ministry_module_stopping())).toBeNull(),
    );
    expect(updateMinistryScheduling).toHaveBeenCalledExactlyOnceWith(
      MINISTRY_ID,
      { serving: true },
    );
    expect(await findPrep(card)).toHaveValue('45');
  });

  it('keeps what is typed through a background refetch', async () => {
    const { card, queryClient } = await openCardWithCache();

    await typeInto(await findPrep(card), '30');
    const readsBefore = getMinistryScheduling.mock.calls.length;
    part = { ...part, wrapUpMinutes: 10 };
    await queryClient.refetchQueries({ queryKey: ['ministries'] });

    expect(getMinistryScheduling.mock.calls.length).toBeGreaterThan(
      readsBefore,
    );
    // Let the row render the refetched read before looking.
    await act(async () => {});
    expect(await findPrep(card)).toHaveValue('30');
    expect(await findWrapUp(card)).toHaveValue('0');
  });

  it('keeps the draft and says so when the save fails', async () => {
    updateMinistryScheduling.mockRejectedValueOnce(new Error('offline'));
    const card = await openCard();

    const user = await typeInto(await findPrep(card), '30');
    await user.click(card.getByRole('button', saveName()));

    expect(await card.findByRole('alert')).toHaveTextContent(
      m.ministry_module_volunteer_scheduling_save_failed(),
    );
    expect(await findPrep(card)).toHaveValue('30');
    expect(card.getByRole('button', saveName())).toBeEnabled();
  });

  it('shows Save pending while the minutes are saved', async () => {
    let finish = () => {};
    updateMinistryScheduling.mockImplementationOnce(
      (_ministryId: string, minutes: PatchBody) =>
        new Promise((resolve) => {
          finish = () => {
            part = { ...part, ...minutes };
            resolve(answer());
          };
        }),
    );
    const card = await openCard();

    const user = await typeInto(await findPrep(card), '30');
    await user.click(card.getByRole('button', saveName()));

    const saving = await card.findByRole('button', {
      name: m.ministry_settings_saving(),
    });
    expect(saving).toBeDisabled();
    finish();
    await waitFor(() =>
      expect(card.getByRole('button', saveName())).toBeDisabled(),
    );
    expect(await findPrep(card)).toHaveValue('30');
  });

  it("can't be edited without the permission, and has no Save", async () => {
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

    expect(await findPrep(card)).toBeDisabled();
    expect(await findWrapUp(card)).toBeDisabled();
    expect(card.queryByRole('button', saveName())).toBeNull();
  });

  it('makes every cached arrival read again after a save', async () => {
    const { card, queryClient } = await openCardWithCache();
    const arrivalKeys = [
      ['my-schedule', 'u1', 'church-1', {}],
      ['assignment-detail', 'assignment-1'],
      ['home', 'serving', 'church-1', 'u1', 'dashboard'],
    ];
    for (const queryKey of arrivalKeys)
      queryClient.setQueryData(queryKey, { cached: true });

    const user = await typeInto(await findPrep(card), '30');
    await user.click(card.getByRole('button', saveName()));

    await waitFor(() =>
      expect(
        arrivalKeys.map(
          (queryKey) => queryClient.getQueryState(queryKey)?.isInvalidated,
        ),
      ).toEqual([true, true, true]),
    );
  });
});

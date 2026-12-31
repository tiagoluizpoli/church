import { m } from '@church/i18n/messages';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SERVICE,
  setupOf,
} from '@/tests/routes/app/_active-church/ministries/$ministryId/settings/usual-setup.fixtures';
import { callerCapabilitiesFixture } from '@/tests/setup/caller-capabilities';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { renderRoute } from '@/tests/setup/render-route';

const MINISTRY_ID = '33333333-3333-4333-8333-333333333331';
const OTHER_MINISTRY_ID = '33333333-3333-4333-8333-333333333332';

const getCallerCapabilities = vi.fn();
const getMinistryScheduling = vi.fn();
const updateMinistryScheduling = vi.fn();
const toastSuccess = vi.fn();

vi.mock('@/utils/api-instances', async () => ({
  adminApi: {
    listMinistries: async () => ({ ministries: [] }),
    getMinistry: async (ministryId: string) => ({
      id: ministryId,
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
    listUsualSetup: async () => setupOf(SERVICE),
    getEventGroups: async () => GROUPS,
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

vi.mock('sonner', () => ({
  toast: { success: (...args: unknown[]) => toastSuccess(...args) },
}));

const SUNDAY = { id: 'template-1', name: 'Culto de Domingo' };
const GROUPS = {
  groups: [{ name: 'Domingos', templates: [SUNDAY] }],
  catchAllName: null,
  templates: [SUNDAY],
};
type State = 'serving' | 'stopping' | 'stopped';

interface StopEnd {
  lastEnd: string;
  cycleNames: string[];
}

interface Part {
  state: State;
  stopWouldWait: boolean;
  prepMinutes?: number;
  wrapUpMinutes?: number;
  stopWouldEndAfter?: StopEnd | null;
  stoppingAfter?: StopEnd | null;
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

const SETTINGS = `/app/ministries/${MINISTRY_ID}/settings`;
const schedulingName = () => m.ministry_module_volunteer_scheduling_name();

function openSettings(path = SETTINGS) {
  return renderRoute({ initialPath: path, churchTimezone: 'UTC' });
}

/** Opens Escala de voluntários in Configurações and answers the page, once it is read. */
async function openCard() {
  openSettings(`${SETTINGS}/scheduling`);
  return findCard();
}

async function findCard() {
  await screen.findByRole('heading', { level: 2, name: schedulingName() });
  return within(document.body);
}

type Card = Awaited<ReturnType<typeof openCard>>;

const findSwitch = (card: Card) =>
  card.findByRole('switch', {
    name: `${m.ministry_module_use_here()} ${schedulingName()}`,
  });

const minutesTitle = () => ({
  level: 3,
  name: m.ministry_module_minutes_title(),
});

/** Beside the title; the list says it too. */
const BADGE = { selector: '[data-slot="badge"]' };

const cancelStop = () => ({ name: m.ministry_module_cancel_stop() });

const tabNames = () =>
  within(screen.getByRole('navigation', { name: m.ministry_tabs_label() }))
    .getAllByRole('link')
    .map((link) => link.textContent);

describe('Escala de voluntários in Configurações', () => {
  it('says the Module is used, only here, above everything the Ministry sets in it', async () => {
    const card = await openCard();

    const toggle = await findSwitch(card);
    expect(toggle).toBeChecked();
    expect(toggle).toBeEnabled();
    expect(toggle).toHaveAccessibleDescription(
      m.ministry_module_use_here_scope(),
    );
    expect(card.queryByText(m.ministry_module_stopping(), BADGE)).toBeNull();
    expect(card.queryByRole('button', cancelStop())).toBeNull();
    await card.findByRole('heading', {
      level: 3,
      name: m.event_groups_title(),
    });
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent),
    ).toEqual([expect.stringContaining(schedulingName())]);
    expect(card.getByRole('heading', minutesTitle())).toBeVisible();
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
      expect(card.queryByRole('heading', minutesTitle())).toBeNull(),
    );
    expect(await findSwitch(card)).not.toBeChecked();
    expect(card.queryByText(m.ministry_module_stopping(), BADGE)).toBeNull();

    await user.click(await findSwitch(card));

    expect(await card.findByRole('heading', minutesTitle())).toBeVisible();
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

    expect(
      await card.findByText(m.ministry_module_stopping(), BADGE),
    ).toBeVisible();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(updateMinistryScheduling).toHaveBeenCalledExactlyOnceWith(
      MINISTRY_ID,
      { serving: false },
    );
    // The way back is where the switch was, and has the focus.
    expect(card.queryByRole('switch')).toBeNull();
    await waitFor(() =>
      expect(card.getByRole('button', cancelStop())).toHaveFocus(),
    );
    expect(card.getByRole('heading', minutesTitle())).toBeVisible();
  });

  it('says in the dialog until when it still serves, and after confirming what the server answered', async () => {
    part = {
      state: 'serving',
      stopWouldWait: true,
      stopWouldEndAfter: {
        lastEnd: '2027-02-28T15:00:00.000Z',
        cycleNames: ['Janeiro', 'Fevereiro'],
      },
    };
    // An Event came in while the dialog was open.
    updateMinistryScheduling.mockImplementation(async () => {
      part = {
        state: 'stopping',
        stopWouldWait: true,
        stopWouldEndAfter: null,
        stoppingAfter: {
          lastEnd: '2027-03-07T15:00:00.000Z',
          cycleNames: ['Janeiro', 'Fevereiro', 'Março'],
        },
      };
      return answer();
    });
    const user = userEvent.setup();
    const card = await openCard();

    await user.click(await findSwitch(card));
    const dialog = within(await screen.findByRole('alertdialog'));
    expect(
      dialog.getByText(
        'O ministério termina os eventos em que já atua e não entra em eventos novos. Ele encerra depois de 28/02/2027 (Janeiro e Fevereiro). Até lá, dá para cancelar. A configuração dele fica guardada.',
      ),
    ).toBeVisible();
    await user.click(
      dialog.getByRole('button', {
        name: m.ministry_module_volunteer_scheduling_stop_confirm(),
      }),
    );

    const line = await card.findByText(
      m.ministry_module_stopping_until({
        date: '07/03/2027',
        cycles: 'Janeiro, Fevereiro e Março',
      }),
    );
    expect(line.closest('[aria-live="polite"]')).not.toBeNull();
  });

  it('serves again after Cancelar encerramento, with the focus on the switch that comes back', async () => {
    part = { state: 'stopping', stopWouldWait: true };
    const user = userEvent.setup();
    const card = await openCard();

    expect(
      await card.findByText(m.ministry_module_stopping(), BADGE),
    ).toBeVisible();
    await user.click(card.getByRole('button', cancelStop()));

    await waitFor(() =>
      expect(card.queryByText(m.ministry_module_stopping(), BADGE)).toBeNull(),
    );
    expect(updateMinistryScheduling).toHaveBeenCalledExactlyOnceWith(
      MINISTRY_ID,
      { serving: true },
    );
    const toggle = await findSwitch(card);
    expect(toggle).toBeChecked();
    expect(toggle).toHaveFocus();
  });

  it('says what a stopping Ministry waits for', async () => {
    part = {
      state: 'stopping',
      stopWouldWait: true,
      stoppingAfter: {
        lastEnd: '2027-02-28T15:00:00.000Z',
        cycleNames: ['Janeiro', 'Fevereiro'],
      },
    };
    const card = await openCard();

    expect(
      await card.findByText(
        m.ministry_module_stopping_until({
          date: '28/02/2027',
          cycles: 'Janeiro e Fevereiro',
        }),
      ),
    ).toBeVisible();
  });

  it.each<State>([
    'serving',
    'stopping',
  ])('has no switch without the permission (%s)', async (state) => {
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

    expect(card.queryByRole('switch')).toBeNull();
    expect(card.queryByRole('button', cancelStop())).toBeNull();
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

describe('Prep and Wrap-up time in Escala de voluntários', () => {
  /** Opens a Ministry's settings of Escala and gives the page, the route's cache and router. */
  async function openCardWithCache(ministryId = MINISTRY_ID) {
    const { queryClient, router } = renderRoute({
      initialPath: `/app/ministries/${ministryId}/settings/scheduling`,
      churchTimezone: 'UTC',
    });
    return { card: await findCard(), queryClient, router };
  }

  const prepName = () => ({ name: m.ministry_module_prep_minutes_label() });
  const wrapUpName = () => ({
    name: m.ministry_module_wrap_up_minutes_label(),
  });
  const saveName = () => ({ name: m.ministry_settings_save() });
  const invalid = () => m.ministry_module_minutes_invalid({ max: 240 });

  const findPrep = (card: Card) => card.findByRole('textbox', prepName());
  const findWrapUp = (card: Card) => card.findByRole('textbox', wrapUpName());
  const findSave = (card: Card) => card.findByRole('button', saveName());

  /** Salvar stays focusable: it is locked with aria-disabled, never disabled. */
  const expectLocked = (button: HTMLElement) => {
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute('aria-disabled', 'true');
  };
  const expectOpen = (button: HTMLElement) => {
    expect(button).toBeEnabled();
    expect(button).not.toHaveAttribute('aria-disabled');
  };

  async function typeInto(field: HTMLElement, value: string) {
    const user = userEvent.setup();
    await user.clear(field);
    if (value) await user.type(field, value);
    return user;
  }

  /** A save whose answer waits for `finish`; the server changes when the request arrives. */
  function holdNextSave() {
    const held = { finish: () => {} };
    updateMinistryScheduling.mockImplementationOnce(
      (_ministryId: string, minutes: PatchBody) => {
        part = { ...part, ...minutes };
        const answerThen = answer();
        return new Promise((resolve) => {
          held.finish = () => resolve(answerThen);
        });
      },
    );
    return held;
  }

  const leaveDialog = () =>
    screen.queryByRole('alertdialog', { name: m.leave_guard_title() });

  it('shows both minutes as saved, and what they do to a time the Ministry serves', async () => {
    part = {
      state: 'serving',
      stopWouldWait: false,
      prepMinutes: 30,
      wrapUpMinutes: 15,
    };
    const card = await openCard();
    const example = (from: string, to: string) =>
      m.ministry_module_minutes_example({
        block: 'Service',
        range: '10:00–12:00',
        from,
        to,
      });

    expect(await findPrep(card)).toHaveValue('30');
    expect(await findWrapUp(card)).toHaveValue('15');
    expect(await card.findByText(example('09:30', '12:15'))).toBeVisible();
    expectLocked(await findSave(card));

    // It follows the typing, and goes away with a value that can't be saved.
    const user = await typeInto(await findPrep(card), '45');
    expect(card.getByText(example('09:15', '12:15'))).toBeVisible();
    await user.type(await findPrep(card), 'x');
    expect(card.queryByText(example('09:15', '12:15'))).toBeNull();
  });

  it('keeps the fields while Encerrando', async () => {
    part = { state: 'stopping', stopWouldWait: true, wrapUpMinutes: 15 };
    const card = await openCard();

    expect(await findWrapUp(card)).toHaveValue('15');
    expect(await findWrapUp(card)).toBeEnabled();
  });

  it('hides the fields and Save once stopped', async () => {
    part = { state: 'stopped', stopWouldWait: false };
    const card = await openCard();

    expect(await findSwitch(card)).not.toBeChecked();
    expect(card.queryByRole('textbox', prepName())).toBeNull();
    expect(card.queryByRole('textbox', wrapUpName())).toBeNull();
    expect(card.queryByRole('button', saveName())).toBeNull();
  });

  it('saves the minutes with Save, sending only the minutes, and confirms', async () => {
    const card = await openCard();

    const user = await typeInto(await findPrep(card), '30');
    await typeInto(await findWrapUp(card), '15');
    expectOpen(await findSave(card));
    await user.click(await findSave(card));

    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledExactlyOnceWith(
        m.ministry_module_minutes_saved_toast(),
      ),
    );
    expect(updateMinistryScheduling).toHaveBeenCalledExactlyOnceWith(
      MINISTRY_ID,
      { prepMinutes: 30, wrapUpMinutes: 15 },
    );
    expectLocked(await findSave(card));
    expect(await findPrep(card)).toHaveValue('30');
    expect(await findWrapUp(card)).toHaveValue('15');
  });

  it.each([
    '0',
    '240',
  ])('accepts %s, sending only the field changed', async (value) => {
    part = { state: 'serving', stopWouldWait: false, prepMinutes: 10 };
    const card = await openCard();

    const user = await typeInto(await findPrep(card), value);
    await user.click(await findSave(card));

    await waitFor(() =>
      expect(updateMinistryScheduling).toHaveBeenCalledExactlyOnceWith(
        MINISTRY_ID,
        { prepMinutes: Number(value) },
      ),
    );
  });

  it.each([
    ['empty', ''],
    ['not a whole number', '1.5'],
    ['not a number', 'abc'],
    ['below 0', '-1'],
    ['above 240', '241'],
  ])('refuses a value that is %s at the field, before sending, and focuses it', async (_why, value) => {
    const card = await openCard();

    const wrapUp = await findWrapUp(card);
    const user = await typeInto(wrapUp, value);
    await user.click(await findSave(card));

    expect(wrapUp).toHaveAccessibleDescription(invalid());
    expect(wrapUp).toHaveAttribute('aria-invalid', 'true');
    expect(wrapUp).toHaveFocus();
    expect(await findPrep(card)).not.toHaveAttribute('aria-invalid');
    expect(updateMinistryScheduling).not.toHaveBeenCalled();

    await typeInto(wrapUp, '20');
    expect(wrapUp).not.toHaveAttribute('aria-invalid', 'true');
  });

  it('never saves a draft when switching off, and drops it once stopped', async () => {
    const card = await openCard();

    const user = await typeInto(await findPrep(card), '30');
    await user.click(await findSwitch(card));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: m.ministry_module_volunteer_scheduling_off_draft_confirm(),
      }),
    );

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

    expect(
      await card.findByText(m.ministry_module_stopping(), BADGE),
    ).toBeVisible();
    expect(updateMinistryScheduling).toHaveBeenCalledExactlyOnceWith(
      MINISTRY_ID,
      { serving: false },
    );
    expect(await findPrep(card)).toHaveValue('30');
    expectOpen(await findSave(card));
  });

  it('keeps what is typed through Cancelar encerramento, without saving it', async () => {
    part = { state: 'stopping', stopWouldWait: true };
    const card = await openCard();

    const user = await typeInto(await findPrep(card), '45');
    await user.click(card.getByRole('button', cancelStop()));

    await waitFor(() =>
      expect(card.queryByText(m.ministry_module_stopping(), BADGE)).toBeNull(),
    );
    expect(updateMinistryScheduling).toHaveBeenCalledExactlyOnceWith(
      MINISTRY_ID,
      { serving: true },
    );
    expect(await findPrep(card)).toHaveValue('45');
  });

  it('drops the fields, saving nothing, when a stop completes while someone types', async () => {
    part = { state: 'stopping', stopWouldWait: true };
    const { card, queryClient, router } = await openCardWithCache();

    await typeInto(await findPrep(card), '30');
    part = { ...part, state: 'stopped', stopWouldWait: false };
    await queryClient.refetchQueries({ queryKey: ['ministries'] });

    await waitFor(() =>
      expect(card.queryByRole('textbox', prepName())).toBeNull(),
    );
    expect(updateMinistryScheduling).not.toHaveBeenCalled();

    await act(() =>
      router.navigate({
        to: '/app/ministries/$ministryId/settings/scheduling',
        params: { ministryId: OTHER_MINISTRY_ID },
      }),
    );
    expect(leaveDialog()).toBeNull();
  });

  it('keeps the field typed in through a background refetch; the other follows it', async () => {
    const { card, queryClient } = await openCardWithCache();

    const user = await typeInto(await findPrep(card), '30');
    const readsBefore = getMinistryScheduling.mock.calls.length;
    // Another admin changed Wrap-up time meanwhile.
    part = { ...part, wrapUpMinutes: 10 };
    await queryClient.refetchQueries({ queryKey: ['ministries'] });

    expect(getMinistryScheduling.mock.calls.length).toBeGreaterThan(
      readsBefore,
    );
    expect(await findWrapUp(card)).toHaveValue('10');
    expect(await findPrep(card)).toHaveValue('30');

    await user.click(await findSave(card));
    await waitFor(() =>
      expect(updateMinistryScheduling).toHaveBeenCalledExactlyOnceWith(
        MINISTRY_ID,
        { prepMinutes: 30 },
      ),
    );
  });

  it("doesn't undo another admin's Wrap-up time when saving Prep time", async () => {
    const card = await openCard();

    const user = await typeInto(await findPrep(card), '30');
    // Another admin saved Wrap-up time after this card read it.
    part = { ...part, wrapUpMinutes: 10 };
    await user.click(await findSave(card));

    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    expect(updateMinistryScheduling).toHaveBeenCalledExactlyOnceWith(
      MINISTRY_ID,
      { prepMinutes: 30 },
    );
    expect(await findWrapUp(card)).toHaveValue('10');
  });

  it('keeps the draft and says so when the save fails, until typing again', async () => {
    updateMinistryScheduling.mockRejectedValueOnce(new Error('offline'));
    const card = await openCard();

    const user = await typeInto(await findPrep(card), '30');
    await user.click(await findSave(card));

    expect(await card.findByRole('alert')).toHaveTextContent(
      m.ministry_module_volunteer_scheduling_save_failed(),
    );
    expect(await findPrep(card)).toHaveValue('30');
    expectOpen(await findSave(card));
    expect(toastSuccess).not.toHaveBeenCalled();

    await user.type(await findPrep(card), '5');
    expect(card.queryByRole('alert')).toBeNull();
  });

  it('reads the minutes again after a save whose answer is lost', async () => {
    updateMinistryScheduling.mockImplementationOnce(
      async (_ministryId: string, minutes: PatchBody) => {
        part = { ...part, ...minutes };
        throw new Error('connection dropped');
      },
    );
    const card = await openCard();

    const user = await typeInto(await findPrep(card), '30');
    await user.click(await findSave(card));
    expect(await card.findByRole('alert')).toBeVisible();

    // The server holds 30 now, so going back to 0 is a change to send.
    await typeInto(await findPrep(card), '0');
    await waitFor(async () => expectOpen(await findSave(card)));
    await user.click(await findSave(card));

    await waitFor(() =>
      expect(updateMinistryScheduling).toHaveBeenLastCalledWith(MINISTRY_ID, {
        prepMinutes: 0,
      }),
    );
  });

  it('reads the state again after a switch whose answer is lost', async () => {
    updateMinistryScheduling.mockImplementationOnce(
      async (_ministryId: string, { serving }: PatchBody) => {
        part = { ...part, state: serving ? 'serving' : 'stopped' };
        throw new Error('connection dropped');
      },
    );
    const user = userEvent.setup();
    const card = await openCard();

    await user.click(await findSwitch(card));

    expect(await card.findByRole('alert')).toBeVisible();
    await waitFor(() =>
      expect(card.queryByRole('textbox', prepName())).toBeNull(),
    );
    expect(await findSwitch(card)).not.toBeChecked();
  });

  it("doesn't let a late minutes answer undo a newer stop", async () => {
    const card = await openCard();
    const held = holdNextSave();

    const user = await typeInto(await findPrep(card), '30');
    await user.click(await findSave(card));
    await card.findByRole('button', { name: m.ministry_settings_saving() });
    await user.click(await findSwitch(card));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: m.ministry_module_volunteer_scheduling_off_draft_confirm(),
      }),
    );
    await waitFor(() =>
      expect(card.queryByRole('textbox', prepName())).toBeNull(),
    );

    // Its answer still says serving, from before the stop.
    await act(async () => held.finish());

    await waitFor(() =>
      expect(updateMinistryScheduling).toHaveBeenCalledTimes(2),
    );
    await act(async () => {});
    expect(await findSwitch(card)).not.toBeChecked();
    expect(card.queryByRole('textbox', prepName())).toBeNull();
  });

  it('keeps focus and shows Save pending while the minutes are saved', async () => {
    const held = holdNextSave();
    const card = await openCard();

    const prep = await findPrep(card);
    const user = await typeInto(prep, '30');
    await user.keyboard('{Enter}');

    const saving = await card.findByRole('button', {
      name: m.ministry_settings_saving(),
    });
    expectLocked(saving);
    expect(prep).toHaveFocus();
    expect(prep).toBeEnabled();
    expect(prep).toHaveAttribute('readonly');
    await user.click(saving);
    expect(updateMinistryScheduling).toHaveBeenCalledTimes(1);
    expect(saving).toHaveFocus();

    await act(async () => held.finish());
    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    const save = await findSave(card);
    expectLocked(save);
    expect(save).toHaveFocus();
    expect(prep).not.toHaveAttribute('readonly');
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
            permission !== 'scheduling:ministry-minutes.change',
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
    await user.click(await findSave(card));

    await waitFor(() =>
      expect(
        arrivalKeys.map(
          (queryKey) => queryClient.getQueryState(queryKey)?.isInvalidated,
        ),
      ).toEqual([true, true, true]),
    );
  });

  it('asks before leaving with an unsaved draft', async () => {
    const { card, router } = await openCardWithCache();

    await typeInto(await findPrep(card), '30');
    act(() => {
      void router.navigate({
        to: '/app/ministries/$ministryId/settings/scheduling',
        params: { ministryId: OTHER_MINISTRY_ID },
      });
    });

    const dialog = await screen.findByRole('alertdialog', {
      name: m.leave_guard_title(),
    });
    expect(
      within(dialog).getByText(
        m.ministry_module_volunteer_scheduling_draft_lost(),
      ),
    ).toBeVisible();
    await userEvent
      .setup()
      .click(
        within(dialog).getByRole('button', { name: m.leave_guard_stay() }),
      );
    await waitFor(() => expect(leaveDialog()).toBeNull());
    expect(await findPrep(card)).toHaveValue('30');
    expect(router.state.location.pathname).toContain(MINISTRY_ID);
  });

  it("starts another Ministry's settings clean, without the draft", async () => {
    // The other Ministry is read first, so its page is cached when we go back.
    const { router } = await openCardWithCache(OTHER_MINISTRY_ID);
    await findPrep(await findCard());
    await act(() =>
      router.navigate({
        to: '/app/ministries/$ministryId/settings/scheduling',
        params: { ministryId: MINISTRY_ID },
      }),
    );
    await typeInto(await findPrep(await findCard()), '30');

    act(() => {
      void router.navigate({
        to: '/app/ministries/$ministryId/settings/scheduling',
        params: { ministryId: OTHER_MINISTRY_ID },
      });
    });
    await userEvent.setup().click(
      within(
        await screen.findByRole('alertdialog', {
          name: m.leave_guard_title(),
        }),
      ).getByRole('button', { name: m.leave_guard_confirm() }),
    );

    await waitFor(() =>
      expect(router.state.location.pathname).toContain(OTHER_MINISTRY_ID),
    );
    expect(await findPrep(await findCard())).toHaveValue('0');
    expect(updateMinistryScheduling).not.toHaveBeenCalled();
  });
});

describe('Configurações of a Ministry the caller leads', () => {
  const leader = {
    ledMinistryIds: [MINISTRY_ID],
    hasVolunteerMembership: true,
  };
  const signInAs = (persona: Parameters<typeof callerCapabilitiesFixture>[0]) =>
    getCallerCapabilities.mockResolvedValue(callerCapabilitiesFixture(persona));
  const minutesField = (card: Card, name: string) =>
    card.findByRole('textbox', { name });
  const notUsed = () => ({
    name: m.ministry_module_volunteer_scheduling_not_used_title(),
  });

  it.each<State>([
    'serving',
    'stopping',
  ])('opens on Escala alone, with no list, no Geral and no switch (%s)', async (state) => {
    signInAs(leader);
    part = { state, stopWouldWait: state === 'stopping' };
    const { router } = openSettings();
    const card = await findCard();

    expect(router.state.location.pathname).toBe(`${SETTINGS}/scheduling`);
    expect(card.getByRole('heading', minutesTitle())).toBeVisible();
    expect(card.queryByRole('switch')).toBeNull();
    expect(card.queryByRole('button', cancelStop())).toBeNull();
    expect(
      card.queryByRole('navigation', { name: m.ministry_tab_settings() }),
    ).toBeNull();
    expect(
      card.queryByRole('button', { name: new RegExp(schedulingName()) }),
    ).toBeNull();
    expect(tabNames()).toContain(m.ministry_tab_settings());
  });

  it('is told while it stops, with the last day', async () => {
    signInAs(leader);
    part = {
      state: 'stopping',
      stopWouldWait: true,
      stoppingAfter: {
        lastEnd: '2027-02-28T15:00:00.000Z',
        cycleNames: ['Fevereiro'],
      },
    };
    const card = await openCard();

    expect(
      await card.findByText(m.ministry_module_stopping(), BADGE),
    ).toBeVisible();
    expect(
      card.getByText(
        m.ministry_module_stopping_until({
          date: '28/02/2027',
          cycles: 'Fevereiro',
        }),
      ),
    ).toBeVisible();
  });

  it.each([
    ['settings', SETTINGS],
    ['settings/scheduling', `${SETTINGS}/scheduling`],
    ['settings/general', `${SETTINGS}/general`],
  ])('has no tab and nothing to edit once the Ministry stopped, and %s says why', async (_, path) => {
    signInAs(leader);
    part = { state: 'stopped', stopWouldWait: false };
    openSettings(path);

    expect(await screen.findByRole('heading', notUsed())).toBeVisible();
    expect(tabNames()).not.toContain(m.ministry_tab_settings());
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(
      screen.getByRole('link', { name: m.ministry_module_open_ministry() }),
    ).toHaveAttribute('href', `/app/ministries/${MINISTRY_ID}/operational`);
  });

  it('saves the minutes, without the switch in the request', async () => {
    signInAs(leader);
    const user = userEvent.setup();
    const card = await openCard();

    const prep = await minutesField(
      card,
      m.ministry_module_prep_minutes_label(),
    );
    await user.clear(prep);
    await user.type(prep, '25');
    await user.click(
      card.getByRole('button', { name: m.ministry_settings_save() }),
    );

    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith(
        m.ministry_module_minutes_saved_toast(),
      ),
    );
    expect(updateMinistryScheduling).toHaveBeenCalledExactlyOnceWith(
      MINISTRY_ID,
      { prepMinutes: 25 },
    );
  });

  it.each([
    ['the leader', leader, false],
    ['an Admin', { isChurchAdmin: true }, true],
  ])('is read-only for %s while Scheduling is locked', async (_who, persona, hasSwitch) => {
    signInAs({ ...persona, schedulingLocked: true });
    const card = await openCard();

    expect(
      await minutesField(card, m.ministry_module_prep_minutes_label()),
    ).toBeDisabled();
    expect(
      card.queryByRole('button', { name: m.ministry_settings_save() }),
    ).toBeNull();
    if (hasSwitch)
      expect(await findSwitch(card)).toHaveAttribute('aria-disabled', 'true');
    else expect(card.queryByRole('switch')).toBeNull();
  });

  it('says the Module is off, with no tab, while the Church has Scheduling off', async () => {
    signInAs({ ...leader, schedulingOff: true });
    openSettings();

    expect(await screen.findByText(m.scheduling_off_title())).toBeVisible();
    expect(screen.queryByText(m.shell_no_access())).toBeNull();
    expect(tabNames()).not.toContain(m.ministry_tab_settings());
  });

  it('is refused for a Ministry they do not lead', async () => {
    signInAs(leader);
    openSettings(`/app/ministries/${OTHER_MINISTRY_ID}/settings`);

    expect(await screen.findByText(m.shell_no_access())).toBeVisible();
    expect(tabNames()).not.toContain(m.ministry_tab_settings());
  });
});

describe('the list of Configurações, for an Admin', () => {
  const list = () =>
    within(
      screen.getAllByRole('navigation', { name: m.ministry_tab_settings() })[0],
    );
  const findList = async () => {
    await screen.findAllByRole('navigation', {
      name: m.ministry_tab_settings(),
    });
    return list();
  };
  const generalLink = () => ({ name: m.ministry_settings_general() });
  const schedulingLink = () => ({ name: new RegExp(`^${schedulingName()}`) });

  it.each<[State, string, string[]]>([
    ['serving', 'scheduling', [m.ministry_settings_modules_used()]],
    ['stopping', 'scheduling', [m.ministry_settings_modules_used()]],
    ['stopped', 'general', [m.ministry_settings_modules_unused()]],
  ])('opens on what the Ministry uses first, and groups Escala by use (%s)', async (state, entry, groups) => {
    part = { state, stopWouldWait: state === 'stopping' };
    const { router } = openSettings();

    const entries = await findList();
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`${SETTINGS}/${entry}`),
    );
    expect(
      entries
        .getAllByRole('list')
        .map((group) => group.previousSibling?.textContent),
    ).toEqual(groups);
    const names = entries.getAllByRole('link').map((link) => link.textContent);
    expect(names).toHaveLength(2);
    expect(names[0]).toBe(m.ministry_settings_general());
    expect(names[1]).toContain(schedulingName());
    expect(
      entries.getByRole(
        'link',
        entry === 'general' ? generalLink() : schedulingLink(),
      ),
    ).toHaveAttribute('aria-current', 'page');
  });

  it('holds the name and archiving in Geral, and follows back and forward', async () => {
    const user = userEvent.setup();
    const { router } = openSettings();
    await findCard();

    await user.click(list().getByRole('link', generalLink()));
    expect(
      await screen.findByRole('heading', { name: m.ministry_archive_title() }),
    ).toBeVisible();
    expect(screen.getByRole('textbox')).toHaveValue('Worship');
    expect(screen.queryByRole('switch')).toBeNull();

    act(() => router.history.back());
    expect(await findSwitch(within(document.body))).toBeChecked();
    act(() => router.history.forward());
    expect(
      await screen.findByRole('heading', { name: m.ministry_archive_title() }),
    ).toBeVisible();
  });

  it('is only Geral, with no list, while the Church has Scheduling off', async () => {
    getCallerCapabilities.mockResolvedValue(
      callerCapabilitiesFixture({ isChurchAdmin: true, schedulingOff: true }),
    );
    openSettings();

    expect(
      await screen.findByRole('heading', { name: m.ministry_archive_title() }),
    ).toBeVisible();
    expect(
      screen.queryByRole('navigation', { name: m.ministry_tab_settings() }),
    ).toBeNull();
    expect(screen.queryByText(schedulingName())).toBeNull();
  });

  it('opens from the title, closes on a choice', async () => {
    const user = userEvent.setup();
    const { router } = openSettings();
    await findCard();

    await user.click(
      screen.getByRole('button', { name: new RegExp(schedulingName()) }),
    );
    const drawer = within(
      await screen.findByRole('dialog', { name: m.ministry_tab_settings() }),
    );
    await user.click(drawer.getByRole('link', generalLink()));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`${SETTINGS}/general`),
    );
    // jsdom never ends the closing animation that takes it away.
    await waitFor(() =>
      expect(
        screen.getByRole('dialog', { name: m.ministry_tab_settings() }),
      ).toHaveAttribute('data-state', 'closed'),
    );
  });

  it.each([
    ['the minutes', () => m.ministry_module_prep_minutes_label(), '30'],
    [
      'the exported Schedule',
      () => m.event_groups_group_name_label(),
      ' e festas',
    ],
  ])('asks before another entry drops changes to %s', async (_what, label, text) => {
    const user = userEvent.setup();
    const { router } = openSettings();
    await findCard();
    const field = await screen.findByRole('textbox', { name: label() });
    await user.type(field, text);

    await user.click(list().getByRole('link', generalLink()));
    let dialog = within(await screen.findByRole('alertdialog'));
    expect(
      dialog.getByText(m.ministry_module_volunteer_scheduling_draft_lost()),
    ).toBeVisible();
    await user.click(
      dialog.getByRole('button', { name: m.leave_guard_stay() }),
    );
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(router.state.location.pathname).toBe(`${SETTINGS}/scheduling`);
    expect(field).toBeInTheDocument();

    await user.click(list().getByRole('link', generalLink()));
    dialog = within(await screen.findByRole('alertdialog'));
    await user.click(
      dialog.getByRole('button', { name: m.leave_guard_confirm() }),
    );
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`${SETTINGS}/general`),
    );
  });

  it('asks once for changes to both the minutes and the groups', async () => {
    const user = userEvent.setup();
    const { router } = openSettings();
    await findCard();
    await user.type(
      await screen.findByRole('textbox', {
        name: m.ministry_module_prep_minutes_label(),
      }),
      '3',
    );
    await user.type(
      await screen.findByRole('textbox', {
        name: m.event_groups_group_name_label(),
      }),
      ' e festas',
    );

    await user.click(list().getByRole('link', generalLink()));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: m.leave_guard_confirm(),
      }),
    );

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`${SETTINGS}/general`),
    );
  });

  it('asks before turning off at once drops changes to the groups', async () => {
    const user = userEvent.setup();
    openSettings();
    const card = await findCard();
    const field = await screen.findByRole('textbox', {
      name: m.event_groups_group_name_label(),
    });
    await user.type(field, ' e festas');

    await user.click(await findSwitch(card));
    let dialog = within(await screen.findByRole('alertdialog'));
    await user.click(
      dialog.getByRole('button', { name: m.leave_guard_stay() }),
    );
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(updateMinistryScheduling).not.toHaveBeenCalled();
    expect(field).toBeInTheDocument();

    await user.click(await findSwitch(card));
    dialog = within(await screen.findByRole('alertdialog'));
    await user.click(
      dialog.getByRole('button', {
        name: m.ministry_module_volunteer_scheduling_off_draft_confirm(),
      }),
    );
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
    expect(updateMinistryScheduling).toHaveBeenCalledExactlyOnceWith(
      MINISTRY_ID,
      { serving: false },
    );
  });

  it('asks before another entry drops a new name', async () => {
    const user = userEvent.setup();
    const { router } = openSettings(`${SETTINGS}/general`);
    await user.type(await screen.findByRole('textbox'), ' Team');

    await user.click(list().getByRole('link', schedulingLink()));
    const dialog = within(await screen.findByRole('alertdialog'));

    expect(
      dialog.getByText(m.ministry_settings_name_leave_description()),
    ).toBeVisible();
    await user.click(
      dialog.getByRole('button', { name: m.leave_guard_stay() }),
    );
    expect(router.state.location.pathname).toBe(`${SETTINGS}/general`);
    await waitFor(() =>
      expect(screen.getByRole('textbox')).toHaveValue('Worship Team'),
    );
  });
});

describe('old addresses of the settings', () => {
  const PAGE = `/app/ministries/${MINISTRY_ID}`;

  it.each([
    ['usual-setup', 'settings/scheduling'],
    ['event-groups', 'settings/scheduling#export'],
    [
      'event-groups?cycleId=cycle-1',
      'settings/scheduling?cycleId=cycle-1#export',
    ],
    ['settings?cycleId=cycle-1', 'settings/scheduling?cycleId=cycle-1'],
  ])('%s opens %s', async (from, to) => {
    const { router } = openSettings(`${PAGE}/${from}`);

    await findCard();
    await waitFor(() =>
      expect(router.state.location.href).toBe(`${PAGE}/${to}`),
    );
    expect(router.history.length).toBe(1);
  });

  it('event-groups scrolls to the exported Schedule once what is above it is there', async () => {
    const scrolledWith: string[] = [];
    const scrollIntoView = vi
      .spyOn(Element.prototype, 'scrollIntoView')
      .mockImplementation(function scroll(this: Element) {
        if (this.id === 'export') scrolledWith.push(this.textContent ?? '');
      });
    openSettings(`${PAGE}/event-groups`);

    await screen.findByRole('radio', { name: m.event_groups_mode_single() });
    await waitFor(() =>
      expect(scrolledWith.at(-1)).toContain(m.event_groups_title()),
    );
    scrollIntoView.mockRestore();
  });

  it.each([
    'usual-setup',
    'usual-setup/block-1',
    'event-groups',
  ])('%s offers nothing to edit where the Ministry does not use Escala', async (from) => {
    part = { state: 'stopped', stopWouldWait: false };
    const { router } = openSettings(`${PAGE}/${from}`);

    const card = await findCard();
    expect(await findSwitch(card)).not.toBeChecked();
    expect(router.state.location.pathname).toBe(`${PAGE}/settings/scheduling`);
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});

import { m } from '@church/i18n/messages';
import { focusManager } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type AxiosResponse } from 'axios';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { callerCapabilitiesFixture } from '@/tests/setup/caller-capabilities';
import type { ChildrenProps } from '@/tests/setup/children-props';
import { renderRoute } from '@/tests/setup/render-route';
import { atViewportWidth } from '@/tests/setup/viewport';

const listCycles = vi.fn();
const listEventTemplates = vi.fn().mockResolvedValue({ templates: [] });
const getCycle = vi.fn();
const getEventTemplate = vi.fn();
const applyPlanningTemplates = vi.fn();
const deleteCycle = vi.fn();
const getCycleOpenSummary = vi.fn();
const openCycle = vi.fn();
const updateCycle = vi.fn();
const church = { schedulingOff: false };
const getSession = vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } } });

vi.mock('@/utils/api-instances', async () => ({
  adminApi: {
    // The server always answers with counts and the next suggestion.
    listCycles: async (...args: unknown[]) => ({
      counts: { draft: 0, open: 0, past: 0 },
      pastMatching: 0,
      currentCycleId: null,
      next: { startDate: '2027-01-01', endDate: '2027-01-31', isDue: false },
      ...(await listCycles(...args)),
    }),
    listEventTemplates: (...args: unknown[]) => listEventTemplates(...args),
    getCycle: (...args: unknown[]) => getCycle(...args),
    getEventTemplate: (...args: unknown[]) => getEventTemplate(...args),
    applyPlanningTemplates: (...args: unknown[]) =>
      applyPlanningTemplates(...args),
    deleteCycle: (...args: unknown[]) => deleteCycle(...args),
    updateCycle: (...args: unknown[]) => updateCycle(...args),
    getCycleOpenSummary: (...args: unknown[]) => getCycleOpenSummary(...args),
    openCycle: (...args: unknown[]) => openCycle(...args),
  },
  activeChurchApi: (await import('@/tests/setup/active-church'))
    .activeChurchApiMock,
  callerCapabilitiesApi: {
    getCallerCapabilities: async () =>
      callerCapabilitiesFixture({ isChurchAdmin: true, ...church }),
  },
}));

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    getSession: (...args: unknown[]) => getSession(...args),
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

function renderCycles(initialPath = '/app/cycles') {
  return renderRoute({ initialPath, churchTimezone: 'UTC' });
}

describe('Cycles routes step-sequence gating (T038, T056)', () => {
  it('defaults to the cycle list view when there are no cycles yet', async () => {
    listCycles.mockResolvedValue({ cycles: [] });

    renderCycles();

    expect(await screen.findByText(m.cycles_filter_status())).toBeVisible();
    expect(screen.queryByText('Event templates')).not.toBeInTheDocument();
    expect(screen.queryByText('Selected cycle review')).not.toBeInTheDocument();
    expect(screen.getByTestId('open-create-cycle-dialog-button')).toBeVisible();
  });

  it('navigates to the cycle review URL once a cycle is selected', async () => {
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-08-01T00:00:00.000Z',
          endDate: '2026-08-31T00:00:00.000Z',
          state: 'draft',
        },
      ],
    });
    getCycle.mockResolvedValue({
      cycle: {
        id: 'cycle-1',
        name: 'August 2026',
        startDate: '2026-08-01T00:00:00.000Z',
        endDate: '2026-08-31T00:00:00.000Z',
        state: 'draft',
      },
      events: [],
      counts: { eventCount: 0, eventTimeBlockCount: 0 },
    });

    const user = userEvent.setup();
    renderCycles();

    expect(await screen.findByText(m.cycles_filter_status())).toBeVisible();
    expect(screen.queryByText('Selected cycle review')).not.toBeInTheDocument();

    const cycleOption = (
      await screen.findAllByRole('link', { name: /^Ver / })
    )[0];
    await user.click(cycleOption);

    expect(await screen.findByText(m.cycle_review_title())).toBeVisible();
    expect(
      screen.getByTestId('open-apply-templates-dialog-button'),
    ).toBeVisible();
    expect(
      screen.queryByTestId('open-template-library-button'),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Event templates')).not.toBeInTheDocument();
  });

  it.each([
    [false, / quando estiver pronto para a escala\.$/],
    [true, / abra o ciclo quando estiver pronto\.$/],
  ])('speaks of the schedule on the review page only while Scheduling is on (off: %s)', async (schedulingOff, ending) => {
    church.schedulingOff = schedulingOff;
    onTestFinished(() => {
      church.schedulingOff = false;
    });
    const cycle = {
      id: 'cycle-1',
      name: 'August 2026',
      startDate: '2026-08-01T00:00:00.000Z',
      endDate: '2026-08-31T00:00:00.000Z',
      state: 'draft',
    };
    listCycles.mockResolvedValue({ cycles: [cycle] });
    getCycle.mockResolvedValue({
      cycle,
      events: [],
      counts: { eventCount: 0, eventTimeBlockCount: 0 },
    });
    renderCycles('/app/cycles/cycle-1');

    expect(await screen.findByText(ending)).toBeVisible();
  });

  it.each([
    [false, /Um rascunho só chega aos ministérios quando é aberto/],
    [true, /normalmente um mês\. O ciclo se encerra sozinho/],
  ])('says a draft reaches the Ministries only while Scheduling is on (off: %s)', async (schedulingOff, words) => {
    church.schedulingOff = schedulingOff;
    onTestFinished(() => {
      church.schedulingOff = false;
    });
    renderCycles();

    expect(await screen.findByText(words)).toBeVisible();
  });

  it.each([
    ['open', m.cycle_review_description_open()],
    ['past', m.cycle_review_description_past()],
  ])('writes the intro for a Cycle that is %s', async (state, description) => {
    const cycle = {
      id: 'cycle-1',
      name: 'August 2026',
      startDate: '2026-08-01T00:00:00.000Z',
      endDate: '2026-08-31T00:00:00.000Z',
      state,
    };
    listCycles.mockResolvedValue({ cycles: [cycle] });
    getCycle.mockResolvedValue({
      cycle,
      events: [],
      counts: { eventCount: 0, eventTimeBlockCount: 0 },
    });
    renderCycles('/app/cycles/cycle-1');

    expect(await screen.findByText(description)).toBeVisible();
  });

  it.each([
    { state: 'open', schedulingOff: false, linked: true },
    { state: 'past', schedulingOff: false, linked: true },
    { state: 'draft', schedulingOff: false, linked: false },
    { state: 'open', schedulingOff: true, linked: false },
  ])('links a Cycle to the Ministries’ Schedules: $state, Scheduling off $schedulingOff', async ({
    state,
    schedulingOff,
    linked,
  }) => {
    church.schedulingOff = schedulingOff;
    onTestFinished(() => {
      church.schedulingOff = false;
    });
    const cycle = {
      id: 'cycle-1',
      name: 'August 2026',
      startDate: '2026-08-01T00:00:00.000Z',
      endDate: '2026-08-31T00:00:00.000Z',
      state,
    };
    listCycles.mockResolvedValue({ cycles: [cycle] });
    getCycle.mockResolvedValue({
      cycle,
      events: [],
      counts: { eventCount: 0, eventTimeBlockCount: 0 },
    });
    renderCycles('/app/cycles/cycle-1');

    expect(await screen.findByText(m.cycle_review_title())).toBeVisible();
    const name = m.cycle_review_ministry_schedules();
    if (!linked) {
      expect(screen.queryByRole('link', { name })).not.toBeInTheDocument();
      return;
    }
    const href = (await screen.findByRole('link', { name })).getAttribute(
      'href',
    );
    const target = new URL(href ?? '', 'http://app.test');
    expect(target.pathname).toBe('/app/schedules');
    expect(target.searchParams.get('search')).toBe('August 2026');
    expect(target.searchParams.get('period')).toBe('all');
  });

  it("titles the new-Event page, and keeps a Draft's other actions outlined with 44px controls on a phone", async () => {
    atViewportWidth(390);
    const cycle = {
      id: 'cycle-1',
      name: 'August 2026',
      startDate: '2026-08-01T00:00:00.000Z',
      endDate: '2026-08-31T00:00:00.000Z',
      state: 'draft',
    };
    listCycles.mockResolvedValue({ cycles: [cycle] });
    getCycle.mockResolvedValue({
      cycle,
      events: [],
      counts: { eventCount: 0, eventTimeBlockCount: 0 },
    });
    const user = userEvent.setup();
    renderCycles('/app/cycles/cycle-1');

    const apply = await screen.findByTestId(
      'open-apply-templates-dialog-button',
    );
    const addEvent = screen.getByRole('link', {
      name: m.cycles_add_event_button(),
    });
    for (const action of [apply, addEvent]) {
      expect(action).toHaveClass('border-border', 'h-11');
      expect(action).not.toHaveClass('bg-primary');
    }

    await user.click(addEvent);

    expect(
      await screen.findByRole('heading', {
        name: m.event_editor_create_title(),
      }),
    ).toBeVisible();
    expect(
      screen.getAllByText(m.event_editor_create_title(), {
        selector: 'h1, h2, [data-slot="card-title"]',
      }),
    ).toHaveLength(1);
  });

  it('is read-only when the selected cycle is open: no apply/manual-event controls', async () => {
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-08-01T00:00:00.000Z',
          endDate: '2026-08-31T00:00:00.000Z',
          state: 'open',
        },
      ],
    });
    getCycle.mockResolvedValue({
      cycle: {
        id: 'cycle-1',
        name: 'August 2026',
        startDate: '2026-08-01T00:00:00.000Z',
        endDate: '2026-08-31T00:00:00.000Z',
        state: 'open',
      },
      events: [],
      counts: { eventCount: 0, eventTimeBlockCount: 0 },
    });

    const user = userEvent.setup();
    renderCycles();

    await user.click(
      (await screen.findAllByRole('link', { name: /^Ver / }))[0],
    );

    expect(await screen.findByTestId('selected-cycle-state')).toHaveTextContent(
      m.cycle_state_open(),
    );
    expect(
      screen.queryByTestId('open-apply-templates-dialog-button'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /add manual event/i }),
    ).not.toBeInTheDocument();
    // An Open Cycle still takes a new Event through the complete editor.
    expect(screen.getByTestId('add-event-link')).toBeVisible();
  });

  it('opens New cycle over the list without leaving /cycles, keeping the page title', async () => {
    listCycles.mockResolvedValue({ cycles: [] });

    const user = userEvent.setup();
    const { router } = renderCycles();

    await screen.findByText(m.cycles_filter_status());
    await user.click(screen.getByTestId('open-create-cycle-dialog-button'));

    expect(
      await screen.findByRole('dialog', { name: m.cycles_form_title_new() }),
    ).toBeVisible();
    expect(router.state.location.pathname).toBe('/app/cycles');
    expect(router.state.location.searchStr).toBe('');
    // The h1 lives in the (now aria-hidden, inert) page behind the dialog,
    // so query it directly instead of screen.getByRole('heading', ...),
    // which excludes aria-hidden content from the accessibility tree.
    expect(document.querySelector('h1')).toHaveTextContent(m.cycles_title());
  });

  it('keeps the template library as a saved-list view and opens creation in a dialog over it without loading a cycle', async () => {
    listCycles.mockResolvedValue({ cycles: [] });

    const user = userEvent.setup();
    renderCycles('/app/event-templates');

    expect(await screen.findByText('Modelos salvos')).toBeVisible();
    expect(screen.queryByTestId('template-name-input')).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('back-from-template-library-button'),
    ).toBeNull();

    await user.click(screen.getByTestId('new-template-button'));

    const dialog = await screen.findByRole('dialog', { name: 'Novo modelo' });
    expect(within(dialog).getByTestId('template-name-input')).toBeVisible();
    // The list stays mounted under the dialog.
    expect(screen.getByText('Modelos salvos')).toBeInTheDocument();
    expect(getCycle).not.toHaveBeenCalled();

    await user.click(within(dialog).getByTestId('cancel-template-button'));
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(screen.getByText('Modelos salvos')).toBeInTheDocument();
  });

  it('opens a saved template in an edit dialog over the library list', async () => {
    const template = {
      id: 'template-1',
      name: 'Sunday Service',
      recurrence: { kind: 'weekly', weekdays: [0] },
      blocks: [
        {
          id: 'block-1',
          label: 'Welcome',
          startTime: '09:00',
          endTime: '09:30',
          order: 0,
        },
      ],
    };
    listCycles.mockResolvedValue({ cycles: [] });
    listEventTemplates.mockResolvedValue({ templates: [template] });
    getEventTemplate.mockResolvedValue(template);

    const user = userEvent.setup();
    renderCycles('/app/event-templates');

    await user.click(await screen.findByTestId('edit-template-button'));

    const dialog = await screen.findByRole('dialog', {
      name: 'Editar modelo',
    });
    expect(
      await within(dialog).findByTestId('template-name-input'),
    ).toHaveValue('Sunday Service');
    expect(screen.getByText('Modelos salvos')).toBeInTheDocument();
  });

  it('deep-links to the edit dialog over the list, without list state', async () => {
    listCycles.mockResolvedValue({ cycles: [] });
    listEventTemplates.mockClear();
    getEventTemplate.mockResolvedValue({
      id: 'template-9',
      name: 'Vigil',
      recurrence: { kind: 'weekly', weekdays: [5] },
      blocks: [
        {
          id: 'block-9',
          label: 'Watch',
          startTime: '22:00',
          endTime: '02:00',
          order: 0,
        },
      ],
    });

    renderCycles('/app/event-templates/template-9');

    const dialog = await screen.findByRole('dialog', {
      name: 'Editar modelo',
    });
    expect(
      await within(dialog).findByTestId('template-name-input'),
    ).toHaveValue('Vigil');
    expect(getEventTemplate).toHaveBeenCalledWith('template-9');
    expect(await screen.findByText('Modelos salvos')).toBeInTheDocument();
  });

  it('keeps the apply-templates dialog open and displays an inline error when template application fails', async () => {
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-08-01T00:00:00.000Z',
          endDate: '2026-08-31T00:00:00.000Z',
          state: 'draft',
        },
      ],
    });
    getCycle.mockResolvedValue({
      cycle: {
        id: 'cycle-1',
        name: 'August 2026',
        startDate: '2026-08-01T00:00:00.000Z',
        endDate: '2026-08-31T00:00:00.000Z',
        state: 'draft',
      },
      events: [],
      counts: { eventCount: 0, eventTimeBlockCount: 0 },
    });
    listEventTemplates.mockResolvedValue({
      templates: [
        {
          id: 'template-1',
          name: 'Sunday Service',
          recurrence: { kind: 'weekly', weekdays: [0] },
          blocks: [
            {
              id: 'block-1',
              label: 'Welcome',
              startTime: '09:00',
              endTime: '09:30',
              order: 0,
            },
          ],
        },
      ],
    });
    applyPlanningTemplates.mockRejectedValue(
      Object.assign(new AxiosError('Conflict'), {
        response: {
          status: 409,
          data: { message: 'Apply templates failed due to conflict' },
        } as AxiosResponse,
      }),
    );

    const user = userEvent.setup();
    renderCycles();

    await user.click(
      (await screen.findAllByRole('link', { name: /^Ver / }))[0],
    );
    await user.click(screen.getByTestId('open-apply-templates-dialog-button'));

    expect(
      await screen.findByRole('dialog', { name: 'Aplicar modelos' }),
    ).toBeVisible();

    const checkbox = screen.getByTestId('template-select-checkbox');
    await waitFor(() => expect(checkbox).toBeChecked());

    const applyButton = screen.getByTestId('apply-templates-button');
    await user.click(applyButton);

    expect(
      screen.getByRole('dialog', { name: 'Aplicar modelos' }),
    ).toBeVisible();
    expect(
      await screen.findByTestId('apply-templates-error'),
    ).toHaveTextContent('Apply templates failed due to conflict');
    expect(checkbox).toBeChecked();
  });
});

describe('CyclesActions (US4)', () => {
  it('renders "Add event" beside "Apply template" for a draft cycle, linking to its nested New Event page', async () => {
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-08-01T00:00:00.000Z',
          endDate: '2026-08-31T00:00:00.000Z',
          state: 'draft',
        },
      ],
    });
    getCycle.mockResolvedValue({
      cycle: {
        id: 'cycle-1',
        name: 'August 2026',
        startDate: '2026-08-01T00:00:00.000Z',
        endDate: '2026-08-31T00:00:00.000Z',
        state: 'draft',
      },
      events: [],
      counts: { eventCount: 0, eventTimeBlockCount: 0 },
    });

    const user = userEvent.setup();
    renderCycles();

    await user.click(
      (await screen.findAllByRole('link', { name: /^Ver / }))[0],
    );

    const actionsRow = await screen.findByTestId('cycles-actions-row');
    const applyTemplateButton = within(actionsRow).getByTestId(
      'open-apply-templates-dialog-button',
    );
    const addEventLink = within(actionsRow).getByRole('link', {
      name: m.cycles_add_event_button(),
    });
    expect(applyTemplateButton).toBeVisible();
    expect(applyTemplateButton).toHaveTextContent('Aplicar modelo');
    expect(addEventLink).toHaveTextContent('Adicionar evento');
    expect(addEventLink).toHaveAttribute(
      'href',
      '/app/cycles/cycle-1/events/new',
    );
  });

  it('leaves the header of an Event page to the page itself', async () => {
    listCycles.mockResolvedValue({ cycles: [] });
    getCycle.mockResolvedValue({
      cycle: {
        id: 'cycle-1',
        name: 'August 2026',
        startDate: '2026-08-01',
        endDate: '2026-08-31',
        state: 'open',
      },
      events: [
        {
          event: {
            id: 'event-1',
            title: 'Retreat',
            status: 'scheduled',
            start: '2026-08-02T09:00:00Z',
            end: '2026-08-02T11:00:00Z',
          },
          eventTimeBlocks: [],
        },
      ],
      counts: { eventCount: 1, eventTimeBlockCount: 0 },
    });

    renderCycles('/app/cycles/cycle-1/events/event-1');

    await screen.findByTestId('event-details-form');
    expect(
      screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent),
    ).toEqual(['Retreat']);
  });

  it('does not render a "Manual exceptions" panel in the review body', async () => {
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-08-01T00:00:00.000Z',
          endDate: '2026-08-31T00:00:00.000Z',
          state: 'draft',
        },
      ],
    });
    getCycle.mockResolvedValue({
      cycle: {
        id: 'cycle-1',
        name: 'August 2026',
        startDate: '2026-08-01T00:00:00.000Z',
        endDate: '2026-08-31T00:00:00.000Z',
        state: 'draft',
      },
      events: [],
      counts: { eventCount: 0, eventTimeBlockCount: 0 },
    });

    const user = userEvent.setup();
    renderCycles();

    await user.click(
      (await screen.findAllByRole('link', { name: /^Ver / }))[0],
    );
    await screen.findByText(m.cycle_review_title());

    expect(screen.queryByText('Manual exceptions')).not.toBeInTheDocument();
  });
});

describe('Cycle deletion', () => {
  function mockCycle(state: 'draft' | 'open') {
    const cycle = {
      id: 'cycle-1',
      name: 'August 2026',
      startDate: '2026-08-01T00:00:00.000Z',
      endDate: '2026-08-31T00:00:00.000Z',
      state,
    };
    listCycles.mockResolvedValue({ cycles: [cycle] });
    getCycle.mockResolvedValue({
      cycle,
      events: [],
      counts: { eventCount: 0, eventTimeBlockCount: 0 },
    });
  }

  it('offers Delete only on a Draft, behind a confirmation that deletes nothing until confirmed', async () => {
    mockCycle('draft');
    const user = userEvent.setup();
    renderCycles();
    await user.click(
      (await screen.findAllByRole('link', { name: /^Ver / }))[0],
    );

    await user.click(await screen.findByTestId('delete-cycle-button'));

    expect(
      await screen.findByRole('alertdialog', {
        name: 'Excluir o ciclo August 2026?',
      }),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(deleteCycle).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('does not offer Delete on an open Cycle', async () => {
    mockCycle('open');
    const user = userEvent.setup();
    renderCycles();
    await user.click(
      (await screen.findAllByRole('link', { name: /^Ver / }))[0],
    );

    await screen.findByTestId('selected-cycle-state');

    expect(screen.queryByTestId('delete-cycle-button')).not.toBeInTheDocument();
  });

  it('returns to the refreshed list with no selection after a confirmed delete', async () => {
    mockCycle('draft');
    deleteCycle.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderCycles();
    await user.click(
      (await screen.findAllByRole('link', { name: /^Ver / }))[0],
    );
    await user.click(await screen.findByTestId('delete-cycle-button'));
    listCycles.mockResolvedValue({ cycles: [] });

    await user.click(
      await screen.findByRole('button', { name: 'Excluir ciclo' }),
    );

    expect(await screen.findByText(m.cycles_filter_status())).toBeVisible();
    expect(deleteCycle).toHaveBeenCalledWith('cycle-1');
    expect(screen.queryByTestId('cycle-option')).not.toBeInTheDocument();
    expect(screen.queryByTestId('selected-cycle-name')).not.toBeInTheDocument();
  });
});

describe('Cycle deletion and Apply against a stale Draft', () => {
  const draft = {
    id: 'cycle-1',
    name: 'August 2026',
    startDate: '2026-08-01',
    endDate: '2026-08-31',
    state: 'draft',
  };

  function eventGroup(id: string, status: string) {
    return {
      event: {
        id,
        title: id,
        start: '2026-08-02T13:00:00.000Z',
        end: '2026-08-02T15:00:00.000Z',
        status,
      },
      eventTimeBlocks: [],
    };
  }

  function refusal(status: number, message: string) {
    const error = new AxiosError(message);
    error.response = {
      status,
      data: { message },
    } as AxiosResponse;
    return error;
  }

  it('counts every owned Event in the delete confirmation, cancelled ones included', async () => {
    listCycles.mockResolvedValue({ cycles: [draft] });
    getCycle.mockResolvedValue({
      cycle: draft,
      events: [
        eventGroup('e1', 'scheduled'),
        eventGroup('e2', 'cancelled'),
        eventGroup('e3', 'cancelled'),
      ],
    });
    const user = userEvent.setup();
    renderCycles('/app/cycles/cycle-1');

    await user.click(await screen.findByTestId('delete-cycle-button'));

    expect(await screen.findByTestId('cycle-delete-count')).toHaveTextContent(
      '3 eventos serão excluídos',
    );
  });

  it('refetches after a stale delete refusal, shows the refusal and hides the Draft actions', async () => {
    listCycles.mockResolvedValue({ cycles: [draft] });
    getCycle.mockResolvedValue({
      cycle: draft,
      events: [],
      counts: { eventCount: 0, eventTimeBlockCount: 0 },
    });
    deleteCycle.mockRejectedValue(
      refusal(409, 'Only a Draft Cycle can be deleted.'),
    );
    const user = userEvent.setup();
    renderCycles('/app/cycles/cycle-1');
    await user.click(await screen.findByTestId('delete-cycle-button'));
    getCycle.mockResolvedValue({
      cycle: { ...draft, state: 'open' },
      events: [],
      counts: { eventCount: 0, eventTimeBlockCount: 0 },
    });

    await user.click(
      await screen.findByRole('button', { name: 'Excluir ciclo' }),
    );

    await waitFor(() =>
      expect(
        screen.queryByTestId('delete-cycle-button'),
      ).not.toBeInTheDocument(),
    );
    expect(screen.queryByTestId('edit-cycle-button')).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('open-apply-templates-dialog-button'),
    ).not.toBeInTheDocument();
  });

  it('refetches after a stale Apply refusal and hides the Draft actions', async () => {
    listCycles.mockResolvedValue({ cycles: [draft] });
    getCycle.mockResolvedValue({
      cycle: draft,
      events: [],
      counts: { eventCount: 0, eventTimeBlockCount: 0 },
    });
    const sunday = {
      id: 'template-1',
      name: 'Sunday',
      recurrence: { kind: 'weekly', weekdays: [0] },
      blocks: [],
    };
    listEventTemplates.mockResolvedValue({ templates: [sunday] });
    applyPlanningTemplates.mockRejectedValue(
      refusal(409, 'Only a Draft Cycle can take templates.'),
    );
    const user = userEvent.setup();
    renderCycles('/app/cycles/cycle-1');
    await user.click(
      await screen.findByTestId('open-apply-templates-dialog-button'),
    );
    getCycle.mockResolvedValue({
      cycle: { ...draft, state: 'open' },
      events: [],
      counts: { eventCount: 0, eventTimeBlockCount: 0 },
    });
    await screen.findAllByTestId('template-select-checkbox');

    await user.click(screen.getByTestId('apply-templates-button'));

    await waitFor(() =>
      expect(
        screen.queryByTestId('delete-cycle-button'),
      ).not.toBeInTheDocument(),
    );
    expect(
      screen.queryByTestId('open-apply-templates-dialog-button'),
    ).not.toBeInTheDocument();
    listEventTemplates.mockResolvedValue({ templates: [] });
  });
});

describe('Cycle edit', () => {
  const draft = {
    id: 'cycle-1',
    name: 'August 2026',
    startDate: '2026-08-01',
    endDate: '2026-08-31',
    state: 'draft' as const,
  };

  it('edits a Draft in place, refreshing its name on the same detail', async () => {
    const renamed = { ...draft, name: 'Retiro de agosto' };
    listCycles.mockResolvedValue({ cycles: [draft] });
    getCycle.mockResolvedValue({
      cycle: draft,
      events: [],
      counts: { eventCount: 0, eventTimeBlockCount: 0 },
    });
    updateCycle.mockImplementation(async () => {
      listCycles.mockResolvedValue({ cycles: [renamed] });
      getCycle.mockResolvedValue({
        cycle: renamed,
        events: [],
        counts: { eventCount: 0, eventTimeBlockCount: 0 },
      });
      return renamed;
    });
    const user = userEvent.setup();
    renderCycles();
    await user.click(
      (await screen.findAllByRole('link', { name: /^Ver / }))[0],
    );

    await user.click(await screen.findByTestId('edit-cycle-button'));
    const name = await screen.findByTestId('cycle-name-input');
    expect(name).toHaveValue('August 2026');
    await user.clear(name);
    await user.type(name, 'Retiro de agosto');
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }));

    await waitFor(() =>
      expect(screen.getByTestId('selected-cycle-name')).toHaveTextContent(
        'Retiro de agosto',
      ),
    );
    expect(updateCycle).toHaveBeenCalledWith('cycle-1', {
      name: 'Retiro de agosto',
      startDate: '2026-08-01',
      endDate: '2026-08-31',
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('drops the name and Draft actions once a refetch finds the Draft deleted', async () => {
    listCycles.mockResolvedValue({ cycles: [draft] });
    getCycle.mockResolvedValue({
      cycle: draft,
      events: [],
      counts: { eventCount: 0, eventTimeBlockCount: 0 },
    });
    const user = userEvent.setup();
    renderCycles();
    await user.click(
      (await screen.findAllByRole('link', { name: /^Ver / }))[0],
    );
    await screen.findByTestId('edit-cycle-button');
    const gone = new AxiosError('not found');
    gone.response = { status: 404, data: {} } as AxiosResponse;
    getCycle.mockRejectedValue(gone);

    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });

    expect(
      await screen.findByTestId('cycle-review-not-found'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('edit-cycle-button')).not.toBeInTheDocument();
    expect(screen.queryByTestId('delete-cycle-button')).not.toBeInTheDocument();
    expect(screen.queryByTestId('add-event-link')).not.toBeInTheDocument();
    expect(screen.queryByText('August 2026')).not.toBeInTheDocument();
  });

  it('does not offer Edit on an open Cycle', async () => {
    const opened = { ...draft, state: 'open' as const };
    listCycles.mockResolvedValue({ cycles: [opened] });
    getCycle.mockResolvedValue({
      cycle: opened,
      events: [],
      counts: { eventCount: 0, eventTimeBlockCount: 0 },
    });
    const user = userEvent.setup();
    renderCycles();
    await user.click(
      (await screen.findAllByRole('link', { name: /^Ver / }))[0],
    );

    await screen.findByTestId('selected-cycle-state');

    expect(screen.queryByTestId('edit-cycle-button')).not.toBeInTheDocument();
  });
});

describe('Cycle header visibility (chip-leak fix)', () => {
  it('shows the server per-state chips, not per-cycle chips, on the plain list route', async () => {
    listCycles.mockResolvedValue({
      cycles: [],
      counts: { draft: 1, open: 2, past: 3 },
    });

    renderCycles();

    expect(await screen.findByTestId('cycles-draft-chip')).toHaveTextContent(
      `${m.cycles_chip_draft()}1`,
    );
    expect(screen.getByTestId('cycles-open-chip')).toHaveTextContent(
      `${m.cycles_chip_open()}2`,
    );
    expect(screen.getByTestId('cycles-past-chip')).toHaveTextContent(
      `${m.cycles_chip_past()}3`,
    );
    expect(screen.queryByTestId('cycle-period-chip')).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('cycle-event-count-chip'),
    ).not.toBeInTheDocument();
  });

  it('clears the selected-cycle stat chips after navigating back to the plain list route', async () => {
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-08-01T00:00:00.000Z',
          endDate: '2026-08-31T00:00:00.000Z',
          state: 'draft',
        },
      ],
      counts: { draft: 1, open: 0, past: 0 },
    });
    getCycle.mockResolvedValue({
      cycle: {
        id: 'cycle-1',
        name: 'August 2026',
        startDate: '2026-08-01T00:00:00.000Z',
        endDate: '2026-08-31T00:00:00.000Z',
        state: 'draft',
      },
      events: [],
      counts: { eventCount: 0, eventTimeBlockCount: 0 },
    });

    const user = userEvent.setup();
    const { router } = renderCycles();

    await user.click(
      (await screen.findAllByRole('link', { name: /^Ver / }))[0],
    );
    expect(await screen.findByTestId('cycle-period-chip')).toBeInTheDocument();

    await router.navigate({ to: '/app/cycles' });

    expect(await screen.findByTestId('cycles-draft-chip')).toBeInTheDocument();
    expect(screen.queryByTestId('cycle-period-chip')).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('cycle-event-count-chip'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('cycle-event-time-block-count-chip'),
    ).not.toBeInTheDocument();
  });

  it('shows a saved-template-count chip on the template library route', async () => {
    listCycles.mockResolvedValue({ cycles: [] });
    listEventTemplates.mockResolvedValue({
      templates: [
        {
          id: 'template-1',
          name: 'Sunday Service',
          recurrence: { kind: 'weekly', weekdays: [0] },
          blocks: [],
        },
        {
          id: 'template-2',
          name: 'Midweek',
          recurrence: { kind: 'weekly', weekdays: [3] },
          blocks: [],
        },
      ],
    });

    renderCycles('/app/event-templates');

    await waitFor(() =>
      expect(
        screen.getByTestId('planning-templates-total-chip'),
      ).toHaveTextContent('2'),
    );
    expect(screen.queryByTestId('cycles-draft-chip')).not.toBeInTheDocument();
  });
});

describe('Cycles list rows', () => {
  it('opens a Cycle through a link to its detail, labelled with its name', async () => {
    listCycles.mockResolvedValue({
      cycles: [
        {
          id: 'cycle-1',
          name: 'August 2026',
          startDate: '2026-08-01T00:00:00.000Z',
          endDate: '2026-08-31T00:00:00.000Z',
          state: 'draft',
        },
      ],
    });

    renderCycles();

    const [open] = await screen.findAllByRole('link', {
      name: m.row_actions_view_label({ name: 'August 2026' }),
    });
    expect(open).toHaveAttribute('href', '/app/cycles/cycle-1');
    expect(open).toHaveTextContent('');
  });
});

describe('Direct Cycle review route', () => {
  function details({
    id,
    name,
    state,
  }: {
    id: string;
    name: string;
    state: string;
  }) {
    return {
      cycle: {
        id,
        name,
        startDate: '2026-10-12',
        endDate: '2026-10-25',
        state,
      },
      counts: { eventCount: 1, eventTimeBlockCount: 1 },
      events: [
        {
          event: {
            id: `${id}-event`,
            title: 'Sunday Service',
            start: '2026-10-18T13:00:00.000Z',
            end: '2026-10-18T15:00:00.000Z',
            status: 'scheduled',
          },
          eventTimeBlocks: [
            {
              id: `${id}-block`,
              label: 'Worship',
              startTime: '2026-10-18T13:00:00.000Z',
              endTime: '2026-10-18T15:00:00.000Z',
            },
          ],
        },
      ],
    };
  }

  it.each([
    'open',
    'past',
  ] as const)('keeps a %s Cycle read-only with localized state and counts', async (state) => {
    listCycles.mockResolvedValue({ cycles: [] });
    getCycle.mockResolvedValue(
      details({ id: 'cycle-1', name: 'October', state }),
    );

    renderCycles('/app/cycles/cycle-1');

    expect(await screen.findByTestId('selected-cycle-state')).toHaveTextContent(
      state === 'open' ? m.cycle_state_open() : m.cycle_state_past(),
    );
    expect(screen.getByTestId('cycle-event-count-chip')).toHaveTextContent('1');
    expect(
      screen.getByTestId('cycle-event-time-block-count-chip'),
    ).toHaveTextContent('1');
    expect(screen.getByTestId('cycle-period-chip')).toHaveTextContent(
      '12/10/2026 → 25/10/2026',
    );
    expect(
      screen.queryByTestId('open-apply-templates-dialog-button'),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId('open-cycle-button')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^(Edit|Delete|Add)/ }),
    ).not.toBeInTheDocument();
  });

  it('refetches the Cycle after Open and removes its Draft controls', async () => {
    listCycles.mockResolvedValue({ cycles: [] });
    getCycle.mockResolvedValue(
      details({ id: 'cycle-1', name: 'October', state: 'draft' }),
    );
    getCycleOpenSummary.mockResolvedValue({
      eventCount: 1,
      prefilledMinistryCount: 0,
    });
    openCycle.mockImplementation(async () => {
      getCycle.mockResolvedValue(
        details({ id: 'cycle-1', name: 'October', state: 'open' }),
      );
    });
    const user = userEvent.setup();
    renderCycles('/app/cycles/cycle-1');

    await user.click(await screen.findByTestId('open-cycle-button'));
    expect(await screen.findByText(m.cycle_open_prefill_zero())).toBeVisible();
    await user.click(screen.getByTestId('confirm-cycle-open-button'));

    expect(await screen.findByTestId('selected-cycle-state')).toHaveTextContent(
      m.cycle_state_open(),
    );
    await waitFor(() =>
      expect(screen.queryByTestId('open-cycle-button')).not.toBeInTheDocument(),
    );
    expect(openCycle).toHaveBeenCalledWith('cycle-1');
    expect(
      screen.queryByTestId('open-apply-templates-dialog-button'),
    ).not.toBeInTheDocument();
  });

  it('never shows the previously reviewed Cycle while navigating directly to another', async () => {
    listCycles.mockResolvedValue({ cycles: [] });
    getCycle.mockImplementation(async (id: string) =>
      id === 'cycle-1'
        ? details({ id, name: 'First Cycle', state: 'draft' })
        : new Promise(() => undefined),
    );

    const { router } = renderCycles('/app/cycles/cycle-1');
    expect((await screen.findAllByText('First Cycle'))[0]).toBeVisible();

    await router.navigate({
      to: '/app/cycles/$cycleId',
      params: { cycleId: 'cycle-2' },
    });

    expect(
      await screen.findByRole('status', { name: m.cycle_review_loading() }),
    ).toBeVisible();
    expect(screen.queryByText('First Cycle')).not.toBeInTheDocument();
    expect(screen.queryByTestId('open-cycle-button')).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('open-apply-templates-dialog-button'),
    ).not.toBeInTheDocument();
  });
});

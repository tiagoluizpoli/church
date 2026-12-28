import { m } from '@church/i18n/messages';
import { parseInstant, setTestClock } from '@lunalabs/time';
import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { AxiosError, type AxiosResponse } from 'axios';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EventEditPage } from '@/features/core/calendar/components/planning-admin/event-edit-page';
import { startHangingRefetch } from '@/tests/setup/refetch';
import { renderWithProviders } from '@/tests/setup/render';
import { fillTimeOfDayField } from '@/tests/setup/time-of-day';

const getCycle = vi.fn();
const updatePlanningEvent = vi.fn();
const updatePlanningEventDetails = vi.fn();
const deletePlanningEvent = vi.fn();
const navigate = vi.fn();
const toastSuccess = vi.fn();

const getChurchSettings = vi.fn();
vi.mock('@/utils/api-instances', () => ({
  churchSettingsApi: {
    getChurchSettings: (...args: unknown[]) => getChurchSettings(...args),
  },
  adminApi: {
    getCycle: (...args: unknown[]) => getCycle(...args),
    updatePlanningEvent: (...args: unknown[]) => updatePlanningEvent(...args),
    updatePlanningEventDetails: (...args: unknown[]) =>
      updatePlanningEventDetails(...args),
    deletePlanningEvent: (...args: unknown[]) => deletePlanningEvent(...args),
  },
}));
const capabilities = vi.hoisted(() => ({ isChurchAdmin: true }));
vi.mock('@/shared/hooks/use-caller-capabilities', async () => {
  const { callerCapabilitiesState } = await import(
    '@/tests/setup/caller-capabilities'
  );
  return {
    useCallerCapabilities: () => callerCapabilitiesState(capabilities),
  };
});
vi.mock('@/shared/components/caller-capabilities-scope', async () => {
  const { DEFAULT_CHURCH_ID } = await import('@/tests/setup/active-church');
  return {
    useCallerCapabilitiesScope: () => ({
      churchId: DEFAULT_CHURCH_ID,
      userId: 'user-1',
    }),
  };
});
vi.mock('sonner', () => ({
  toast: {
    success: (...args: unknown[]) => toastSuccess(...args),
    error: vi.fn(),
  },
}));

interface MockLinkProps {
  children: ReactNode;
  to: string;
  params?: Record<string, string>;
}

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, params }: MockLinkProps) => (
    <a href={to.replace('$cycleId', params?.cycleId ?? '')}>{children}</a>
  ),
  useNavigate: () => navigate,
}));

/** São Paulo is UTC-3 with no DST. */
const SAO_PAULO = 'America/Sao_Paulo';

interface CycleResponseInput {
  state?: 'draft' | 'open' | 'past';
  eventStatus?: 'draft' | 'scheduled' | 'cancelled';
}

/**
 * A Draft Cycle holding Sunday 18 Oct 09:00–12:00 (Welcome 09–10, Service
 * 10–12) and another Event, in São Paulo time.
 */
function cycleResponse({
  state = 'draft',
  eventStatus = 'draft',
}: CycleResponseInput = {}) {
  return {
    cycle: {
      id: 'cycle-1',
      name: 'October',
      startDate: '2026-10-12',
      endDate: '2026-10-25',
      state,
    },
    events: [
      {
        event: {
          id: 'event-0',
          title: 'Other',
          start: '2026-10-14T22:00:00.000Z',
          end: '2026-10-15T00:00:00.000Z',
          status: eventStatus,
        },
        eventTimeBlocks: [],
      },
      {
        event: {
          id: 'event-1',
          title: 'Sunday',
          location: 'Main hall',
          start: '2026-10-18T12:00:00.000Z',
          end: '2026-10-18T15:00:00.000Z',
          status: eventStatus,
        },
        eventTimeBlocks: [
          {
            id: 'block-welcome',
            label: 'Welcome',
            isPublic: false,
            place: null,
            placeAddressId: null,
            startTime: '2026-10-18T12:00:00.000Z',
            endTime: '2026-10-18T13:00:00.000Z',
          },
          {
            id: 'block-service',
            label: 'Service',
            isPublic: false,
            place: null,
            placeAddressId: null,
            startTime: '2026-10-18T13:00:00.000Z',
            endTime: '2026-10-18T15:00:00.000Z',
          },
        ],
      },
    ],
  };
}

interface RefusalInput {
  status: number;
  data: unknown;
}

function refusal({ status, data }: RefusalInput) {
  return new AxiosError('refused', String(status), undefined, undefined, {
    status,
    data,
  } as AxiosResponse);
}

interface RenderPageInput {
  eventId?: string;
}

function renderPage({ eventId = 'event-1' }: RenderPageInput = {}) {
  return renderWithProviders(
    <EventEditPage cycleId="cycle-1" eventId={eventId} />,
    { churchTimezone: SAO_PAULO },
  );
}

function titleInput() {
  return screen.getByLabelText(m.event_editor_title_label());
}

function rows() {
  return screen.getAllByTestId('event-time-block-row');
}

function rowLabel(row: HTMLElement) {
  return within(row).getByLabelText(m.event_editor_block_label());
}

function saveButton() {
  return screen.getByRole('button', { name: m.event_editor_create_submit() });
}

interface SetTimeInput {
  user: UserEvent;
  testId: string;
  time: string;
}

function setTime({ user, testId, time }: SetTimeInput) {
  return fillTimeOfDayField({
    user,
    field: screen.getByTestId(`${testId}-time`),
    time,
  });
}

const SAVED_GRAPH = { event: { id: 'event-1' }, eventTimeBlocks: [] };

beforeEach(() => {
  vi.clearAllMocks();
  getCycle.mockResolvedValue(cycleResponse());
});

describe('EventEditPage', () => {
  it('loads the Event by route id with its saved rows, and Cancel returns without a write', async () => {
    renderPage();

    expect(await screen.findByTestId('event-editor-form')).toBeInTheDocument();
    expect(getCycle).toHaveBeenCalledWith('cycle-1');
    expect(titleInput()).toHaveValue('Sunday');
    expect(screen.getByLabelText(m.event_editor_location_label())).toHaveValue(
      'Main hall',
    );
    expect(rows().map((row) => rowLabel(row))).toEqual([
      expect.objectContaining({ value: 'Welcome' }),
      expect.objectContaining({ value: 'Service' }),
    ]);
    expect(
      screen.getByRole('link', { name: m.event_editor_cancel() }),
    ).toHaveAttribute('href', '/app/cycles/cycle-1');
    expect(updatePlanningEvent).not.toHaveBeenCalled();
  });

  it('saves the complete graph keeping retained ids, then returns to the review revealing the Event', async () => {
    updatePlanningEvent.mockResolvedValue(SAVED_GRAPH);
    const user = userEvent.setup();
    renderPage();
    await screen.findByTestId('event-editor-form');

    const welcome = rowLabel(rows()[0] as HTMLElement);
    await user.clear(welcome);
    await user.type(welcome, 'Arrival');
    await user.click(
      screen.getByRole('button', {
        name: m.event_editor_block_remove({ number: 2 }),
      }),
    );
    await user.click(
      screen.getByRole('button', { name: m.event_editor_block_add() }),
    );
    await user.type(rowLabel(rows()[1] as HTMLElement), 'Lunch');
    await setTime({ user, testId: 'event-block-2-start', time: '11:00' });
    await user.click(saveButton());

    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith({
        to: '/app/cycles/$cycleId',
        params: { cycleId: 'cycle-1' },
        search: { eventId: 'event-1' },
      }),
    );
    expect(updatePlanningEvent).toHaveBeenCalledTimes(1);
    expect(updatePlanningEvent).toHaveBeenCalledWith('cycle-1', 'event-1', {
      title: 'Sunday',
      location: 'Main hall',
      start: '2026-10-18T12:00:00.000Z',
      end: '2026-10-18T15:00:00.000Z',
      eventTimeBlocks: [
        {
          id: 'block-welcome',
          label: 'Arrival',
          startTime: '2026-10-18T12:00:00.000Z',
          endTime: '2026-10-18T13:00:00.000Z',
          isPublic: false,
          place: '',
          placeAddressId: null,
        },
        {
          label: 'Lunch',
          startTime: '2026-10-18T14:00:00.000Z',
          endTime: '2026-10-18T15:00:00.000Z',
          isPublic: false,
          place: '',
          placeAddressId: null,
        },
      ],
    });
    expect(toastSuccess).toHaveBeenCalledWith(m.event_editor_updated_toast());
  });

  it('flags a shrink that leaves a saved row outside the proposed bounds and disables Save', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByTestId('event-editor-form');

    await setTime({ user, testId: 'event-end', time: '11:00' });

    expect(screen.getByTestId('event-block-2-end-error')).toHaveTextContent(
      m.error_validation_event_time_block_out_of_bounds(),
    );
    expect(screen.queryByTestId('event-block-1-end-error')).toBeNull();
    expect(saveButton()).toBeDisabled();
  });

  it('keeps every input on a refusal, places it beside the named row and retries', async () => {
    updatePlanningEvent
      .mockRejectedValueOnce(
        refusal({
          status: 422,
          data: {
            error: 'VALIDATION_ERROR',
            reason: 'EVENT_TIME_BLOCK_OUT_OF_BOUNDS',
            field: 'eventTimeBlocks.1',
            message: m.error_validation_event_time_block_out_of_bounds(),
          },
        }),
      )
      .mockResolvedValueOnce(SAVED_GRAPH);
    const user = userEvent.setup();
    renderPage();
    await screen.findByTestId('event-editor-form');
    await user.clear(titleInput());
    await user.type(titleInput(), 'Sunday gathering');

    await user.click(saveButton());

    expect(
      await screen.findByTestId('event-block-2-end-error'),
    ).toHaveTextContent(m.error_validation_event_time_block_out_of_bounds());
    expect(titleInput()).toHaveValue('Sunday gathering');
    expect(navigate).not.toHaveBeenCalled();

    await user.click(saveButton());
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    expect(updatePlanningEvent).toHaveBeenCalledTimes(2);
  });

  it('reloads the authoritative Cycle after a state conflict and offers no draft form', async () => {
    updatePlanningEvent.mockRejectedValue(
      refusal({
        status: 409,
        data: {
          error: 'ILLEGAL_STATE_TRANSITION',
          message: m.error_illegal_state_transition(),
        },
      }),
    );
    const user = userEvent.setup();
    renderPage();
    await screen.findByTestId('event-editor-form');
    getCycle.mockResolvedValue(
      cycleResponse({ state: 'past', eventStatus: 'scheduled' }),
    );

    await user.click(saveButton());

    expect(await screen.findByTestId('event-edit-not-draft')).toHaveTextContent(
      m.event_editor_edit_not_draft(),
    );
    expect(getCycle).toHaveBeenCalledTimes(2);
    expect(navigate).not.toHaveBeenCalled();
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it('shows pending status and submits once while saving', async () => {
    let resolveSave: (value: unknown) => void = () => undefined;
    updatePlanningEvent.mockReturnValue(
      new Promise((resolve) => {
        resolveSave = resolve;
      }),
    );
    const user = userEvent.setup();
    renderPage();
    await screen.findByTestId('event-editor-form');

    await user.click(saveButton());
    const pending = await screen.findByRole('button', {
      name: m.event_editor_saving(),
    });
    expect(pending).toBeDisabled();
    await user.click(pending);
    expect(updatePlanningEvent).toHaveBeenCalledTimes(1);

    resolveSave(SAVED_GRAPH);
    await waitFor(() => expect(navigate).toHaveBeenCalled());
  });

  it('retries a failed Cycle load', async () => {
    getCycle.mockRejectedValueOnce(new Error('offline'));
    const user = userEvent.setup();
    renderPage();

    const alert = await screen.findByTestId('event-edit-load-error');
    expect(alert).toHaveTextContent(m.cycle_review_error());
    await user.click(within(alert).getByRole('button'));

    expect(await screen.findByTestId('event-editor-form')).toBeInTheDocument();
  });

  it('scopes not-found to the Cycle and the Event, and refuses a non-Draft Event', async () => {
    getCycle.mockRejectedValueOnce(refusal({ status: 404, data: {} }));
    const first = renderPage();
    expect(
      await screen.findByTestId('event-edit-cycle-not-found'),
    ).toHaveTextContent(m.cycle_review_not_found());
    first.unmount();

    const second = renderPage({ eventId: 'event-of-another-cycle' });
    expect(
      await screen.findByTestId('event-edit-event-not-found'),
    ).toHaveTextContent(m.event_editor_event_not_found());
    second.unmount();

    // An Open Cycle's Event reopened to draft is still not editable here.
    getCycle.mockResolvedValue(cycleResponse({ state: 'open' }));
    renderPage();
    expect(
      await screen.findByTestId('event-edit-not-draft'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('event-editor-form')).not.toBeInTheDocument();
  });
});

describe('Delete a Draft Event', () => {
  async function openDialog(user: UserEvent) {
    await screen.findByTestId('event-editor-form');
    await user.click(screen.getByTestId('event-delete-open'));
    return screen.findByRole('alertdialog');
  }

  it('dismissing the confirmation makes no request', async () => {
    const user = userEvent.setup();
    renderPage();
    const dialog = await openDialog(user);
    expect(dialog).toHaveTextContent(m.event_editor_delete_title());

    await user.click(
      within(dialog).getByRole('button', {
        name: m.event_editor_delete_dismiss(),
      }),
    );

    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument(),
    );
    expect(deletePlanningEvent).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('shows pending status, submits once, then returns to the review', async () => {
    let resolveDelete: (value: unknown) => void = () => undefined;
    deletePlanningEvent.mockReturnValue(
      new Promise((resolve) => {
        resolveDelete = resolve;
      }),
    );
    const user = userEvent.setup();
    renderPage();
    await openDialog(user);

    await user.click(screen.getByTestId('event-delete-confirm'));
    const pending = await screen.findByRole('button', {
      name: m.event_editor_deleting(),
    });
    expect(pending).toBeDisabled();
    await user.click(pending);
    expect(deletePlanningEvent).toHaveBeenCalledTimes(1);
    expect(deletePlanningEvent).toHaveBeenCalledWith('cycle-1', 'event-1');

    resolveDelete(undefined);
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith({
        to: '/app/cycles/$cycleId',
        params: { cycleId: 'cycle-1' },
      }),
    );
    expect(toastSuccess).toHaveBeenCalledWith(m.event_editor_deleted_toast());
  });

  it('keeps the confirmation on failure and retries', async () => {
    deletePlanningEvent.mockRejectedValueOnce(
      refusal({ status: 500, data: { message: 'Server broke' } }),
    );
    const user = userEvent.setup();
    renderPage();
    await openDialog(user);

    await user.click(screen.getByTestId('event-delete-confirm'));

    expect(await screen.findByTestId('event-delete-error')).toBeInTheDocument();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();

    deletePlanningEvent.mockResolvedValue(undefined);
    await user.click(screen.getByTestId('event-delete-confirm'));
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    expect(deletePlanningEvent).toHaveBeenCalledTimes(2);
  });

  it('reloads the authoritative Cycle after a state conflict and hides draft actions', async () => {
    deletePlanningEvent.mockRejectedValue(
      refusal({
        status: 409,
        data: {
          error: 'ILLEGAL_STATE_TRANSITION',
          message: m.error_illegal_state_transition(),
        },
      }),
    );
    const user = userEvent.setup();
    renderPage();
    await openDialog(user);
    getCycle.mockResolvedValue(
      cycleResponse({ state: 'past', eventStatus: 'scheduled' }),
    );

    await user.click(screen.getByTestId('event-delete-confirm'));

    expect(
      await screen.findByTestId('event-edit-not-draft'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('event-delete-open')).not.toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('Edit Open Event details', () => {
  beforeEach(() => {
    getCycle.mockResolvedValue(
      cycleResponse({ state: 'open', eventStatus: 'scheduled' }),
    );
  });

  it('offers Cancel event in the header until the Event starts', async () => {
    setTestClock({ instant: parseInstant({ value: '2026-10-01T12:00:00Z' }) });
    const { unmount } = renderPage();
    await screen.findByTestId('event-details-form');
    expect(
      screen.getByRole('button', {
        name: m.event_cancel_action_label({ title: 'Sunday' }),
      }),
    ).toBeInTheDocument();
    unmount();

    setTestClock({ instant: parseInstant({ value: '2026-10-18T12:00:00Z' }) });
    renderPage();
    await screen.findByTestId('event-details-form');
    expect(
      screen.queryByRole('button', {
        name: m.event_cancel_action_label({ title: 'Sunday' }),
      }),
    ).not.toBeInTheDocument();
  });

  it('keeps the Draft times-and-blocks instructions out of the header', async () => {
    renderPage();
    await screen.findByTestId('event-details-form');
    expect(
      screen.queryByText(m.event_editor_edit_description()),
    ).not.toBeInTheDocument();
    expect(screen.getByText(m.event_details_description())).toBeVisible();
  });

  it('is headed by the Event name, with what can be corrected, at the New Event width', async () => {
    renderPage();
    const form = await screen.findByTestId('event-details-form');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Sunday' }),
    ).toBeVisible();
    expect(screen.getByText(m.event_details_description())).toBeVisible();
    expect(screen.queryByText(m.event_editor_edit_title())).toBeNull();
    expect(form).toHaveClass('max-w-3xl');
  });

  it('explains Público beside a switch, as a template does', async () => {
    renderPage();
    const form = await screen.findByTestId('event-details-form');
    const [welcome] = within(form).getAllByRole('switch', {
      name: m.event_templates_block_public(),
    });
    expect(welcome).toHaveAccessibleDescription(
      m.event_templates_block_public_hint(),
    );
  });

  it('saves the title, location and Público of each unstarted block, then returns to the review revealing the Event', async () => {
    updatePlanningEventDetails.mockResolvedValue(SAVED_GRAPH);
    setTestClock({ instant: parseInstant({ value: '2026-10-01T12:00:00Z' }) });
    const user = userEvent.setup();
    renderPage();
    const form = await screen.findByTestId('event-details-form');
    expect(screen.queryByTestId('event-editor-form')).not.toBeInTheDocument();
    expect(
      within(form).getByLabelText(m.event_editor_title_label()),
    ).toHaveValue('Sunday');

    const title = within(form).getByLabelText(m.event_editor_title_label());
    await user.clear(title);
    await user.type(title, 'Worship');
    await user.clear(
      within(form).getByLabelText(m.event_editor_location_label()),
    );
    await user.click(
      within(form).getByRole('button', { name: m.event_details_submit() }),
    );

    await waitFor(() =>
      expect(updatePlanningEventDetails).toHaveBeenCalledWith(
        'cycle-1',
        'event-1',
        {
          title: 'Worship',
          location: '',
          eventTimeBlocks: [
            {
              id: 'block-welcome',
              isPublic: false,
              place: '',
              placeAddressId: null,
            },
            {
              id: 'block-service',
              isPublic: false,
              place: '',
              placeAddressId: null,
            },
          ],
        },
      ),
    );
    expect(updatePlanningEvent).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith(
        m.event_details_updated_toast(),
      ),
    );
    expect(navigate).toHaveBeenCalledWith({
      to: '/app/cycles/$cycleId',
      params: { cycleId: 'cycle-1' },
      search: { eventId: 'event-1' },
    });
  });

  it('keeps the input and shows the localized error on a refusal', async () => {
    updatePlanningEventDetails.mockRejectedValue(
      refusal({
        status: 409,
        data: {
          error: 'ILLEGAL_STATE_TRANSITION',
          message: m.error_illegal_state_transition(),
        },
      }),
    );
    const user = userEvent.setup();
    renderPage();
    await screen.findByTestId('event-details-form');

    await user.type(titleInput(), '!');
    await user.click(
      screen.getByRole('button', { name: m.event_details_submit() }),
    );

    expect(await screen.findByTestId('event-form-error')).toHaveTextContent(
      m.error_illegal_state_transition(),
    );
    expect(titleInput()).toHaveValue('Sunday!');
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it('names a cancelled Event and says it was cancelled, with no edit copy', async () => {
    getCycle.mockResolvedValue(
      cycleResponse({ state: 'open', eventStatus: 'cancelled' }),
    );
    renderPage();

    expect(await screen.findByTestId('event-edit-not-draft')).toHaveTextContent(
      m.event_editor_event_cancelled(),
    );
    expect(screen.getByText('Sunday')).toBeVisible();
    expect(screen.queryByText(m.event_editor_edit_title())).toBeNull();
    expect(screen.queryByText(m.event_editor_edit_description())).toBeNull();
  });

  it('is read-only in a Past Cycle', async () => {
    getCycle.mockResolvedValue(
      cycleResponse({ state: 'past', eventStatus: 'scheduled' }),
    );
    renderPage();

    expect(
      await screen.findByTestId('event-edit-not-draft'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('event-details-form')).not.toBeInTheDocument();
  });
});

const CAMPINAS = {
  number: '10',
  complement: null,
  bairro: 'Centro',
  city: 'Campinas',
  uf: 'SP',
};

describe('Público and place on an Open Event', () => {
  beforeEach(() => {
    getChurchSettings.mockResolvedValue({ addresses: [] });
    getCycle.mockResolvedValue(
      cycleResponse({ state: 'open', eventStatus: 'scheduled' }),
    );
    capabilities.isChurchAdmin = true;
  });

  it('sends the ticked Público and place of a block that has not started', async () => {
    updatePlanningEventDetails.mockResolvedValue(SAVED_GRAPH);
    setTestClock({ instant: parseInstant({ value: '2026-10-01T12:00:00Z' }) });
    const user = userEvent.setup();
    renderPage();
    const form = await screen.findByTestId('event-details-form');

    const [checkbox] = within(form).getAllByTestId('event-block-public-switch');
    const [place] = within(form).getAllByTestId('event-block-place-input');
    await user.click(checkbox as HTMLElement);
    await user.type(place as HTMLElement, ' Annex ');
    await user.click(
      within(form).getByRole('button', { name: m.event_details_submit() }),
    );

    await waitFor(() =>
      expect(updatePlanningEventDetails).toHaveBeenCalledWith(
        'cycle-1',
        'event-1',
        expect.objectContaining({
          eventTimeBlocks: [
            {
              id: 'block-welcome',
              isPublic: true,
              place: 'Annex',
              placeAddressId: null,
            },
            {
              id: 'block-service',
              isPublic: false,
              place: '',
              placeAddressId: null,
            },
          ],
        }),
      ),
    );
  });

  it("picks one of the Church's addresses as a block's place, beside free text", async () => {
    getChurchSettings.mockResolvedValue({
      addresses: [
        { id: 'address-templo', label: 'Templo', ...CAMPINAS },
        { id: 'address-anexo', label: null, ...CAMPINAS, street: 'Rua B' },
      ],
    });
    updatePlanningEventDetails.mockResolvedValue(SAVED_GRAPH);
    setTestClock({ instant: parseInstant({ value: '2026-10-01T12:00:00Z' }) });
    const user = userEvent.setup();
    renderPage();
    const form = await screen.findByTestId('event-details-form');

    const [picker] = await within(form).findAllByTestId(
      'event-block-place-select',
    );
    await user.click(picker as HTMLElement);
    expect(
      (await screen.findAllByRole('option')).map(
        (option) => option.textContent,
      ),
    ).toEqual([
      m.time_block_place_none(),
      'Templo',
      'Rua B, 10 · Centro · Campinas/SP',
      m.time_block_place_free_text(),
    ]);
    await user.click(screen.getByRole('option', { name: 'Templo' }));
    await user.click(
      within(form).getByRole('button', { name: m.event_details_submit() }),
    );

    await waitFor(() =>
      expect(updatePlanningEventDetails).toHaveBeenCalledWith(
        'cycle-1',
        'event-1',
        expect.objectContaining({
          eventTimeBlocks: [
            {
              id: 'block-welcome',
              isPublic: false,
              place: '',
              placeAddressId: 'address-templo',
            },
            {
              id: 'block-service',
              isPublic: false,
              place: '',
              placeAddressId: null,
            },
          ],
        }),
      ),
    );
  });

  it('locks a block that has started and sends no change for it', async () => {
    updatePlanningEventDetails.mockResolvedValue(SAVED_GRAPH);
    setTestClock({ instant: parseInstant({ value: '2026-10-18T12:30:00Z' }) });
    const user = userEvent.setup();
    renderPage();
    const form = await screen.findByTestId('event-details-form');

    const [welcome, service] = within(form).getAllByTestId(
      'event-block-public-switch',
    );
    expect(welcome).toHaveAttribute('aria-disabled', 'true');
    expect(service).not.toHaveAttribute('aria-disabled', 'true');
    await user.click(
      within(form).getByRole('button', { name: m.event_details_submit() }),
    );

    await waitFor(() =>
      expect(updatePlanningEventDetails).toHaveBeenCalledWith(
        'cycle-1',
        'event-1',
        expect.objectContaining({
          eventTimeBlocks: [
            {
              id: 'block-service',
              isPublic: false,
              place: '',
              placeAddressId: null,
            },
          ],
        }),
      ),
    );
  });

  it('hides the controls and sends no block fields to a non-admin', async () => {
    updatePlanningEventDetails.mockResolvedValue(SAVED_GRAPH);
    capabilities.isChurchAdmin = false;
    const user = userEvent.setup();
    renderPage();
    const form = await screen.findByTestId('event-details-form');

    expect(
      screen.queryByTestId('event-block-public-switch'),
    ).not.toBeInTheDocument();
    await user.click(
      within(form).getByRole('button', { name: m.event_details_submit() }),
    );
    await waitFor(() =>
      expect(updatePlanningEventDetails).toHaveBeenCalledWith(
        'cycle-1',
        'event-1',
        { title: 'Sunday', location: 'Main hall', eventTimeBlocks: undefined },
      ),
    );
  });
});

describe('Público and place in the Draft editor', () => {
  beforeEach(() => {
    capabilities.isChurchAdmin = true;
  });

  it('prefills the saved values and sends the edited ones', async () => {
    const cycle = cycleResponse();
    const [welcome] = cycle.events[1]?.eventTimeBlocks ?? [];
    Object.assign(welcome ?? {}, { isPublic: true, place: 'Annex' });
    getCycle.mockResolvedValue(cycle);
    updatePlanningEvent.mockResolvedValue(SAVED_GRAPH);
    setTestClock({ instant: parseInstant({ value: '2026-10-01T12:00:00Z' }) });
    const user = userEvent.setup();
    renderPage();
    await screen.findByTestId('event-editor-form');

    const [checkbox] = screen.getAllByTestId('event-block-public-switch');
    const [place] = screen.getAllByTestId('event-block-place-input');
    expect(checkbox).toBeChecked();
    expect(place).toHaveValue('Annex');
    await user.clear(place as HTMLElement);
    await user.type(place as HTMLElement, 'Hall');
    await user.click(saveButton());

    await waitFor(() =>
      expect(updatePlanningEvent).toHaveBeenCalledWith(
        'cycle-1',
        'event-1',
        expect.objectContaining({
          eventTimeBlocks: [
            expect.objectContaining({
              id: 'block-welcome',
              isPublic: true,
              place: 'Hall',
            }),
            expect.objectContaining({ id: 'block-service', isPublic: false }),
          ],
        }),
      ),
    );
  });
});

describe('EventEditPage loading', () => {
  it('shows a busy skeleton on first load', async () => {
    getCycle.mockReturnValue(new Promise(() => undefined));
    renderPage();
    const loading = await screen.findByRole('status', {
      name: m.event_editor_loading(),
    });
    expect(loading).toHaveAttribute('aria-busy', 'true');
    await waitFor(() =>
      expect(loading.querySelector('[data-slot="skeleton"]')).not.toBeNull(),
    );
  });

  it('keeps the form on screen while a refetch is in flight', async () => {
    const queryClient = new QueryClient();
    renderWithProviders(<EventEditPage cycleId="cycle-1" eventId="event-1" />, {
      churchTimezone: SAO_PAULO,
      queryClient,
    });
    const title = await screen.findByLabelText(m.event_editor_title_label());

    await startHangingRefetch({ queryClient, read: getCycle });

    expect(title).toBeInTheDocument();
    expect(titleInput()).toBeInTheDocument();
    expect(
      screen.queryByRole('status', { name: m.event_editor_loading() }),
    ).toBeNull();
  });
});

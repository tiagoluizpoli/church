import { m } from '@church/i18n/messages';
import { overwriteGetLocale } from '@church/i18n/runtime';
import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type AxiosResponse } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventCancelDialog } from '@/features/core/calendar/components/planning-admin/event-cancel-dialog';
import { TimezoneProvider } from '@/shared/components/timezone-provider';
import { waitForDialogFocus } from '@/tests/setup/dialog';
import { renderWithProviders } from '@/tests/setup/render';

const previewPlanningEventCancellation = vi.fn();
const cancelPlanningEvent = vi.fn();
const previewPlanningEventTimeBlockCancellation = vi.fn();
const cancelPlanningEventTimeBlock = vi.fn();
const toastError = vi.fn();

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: (...args: unknown[]) => toastError(...args),
  },
}));

vi.mock('@/utils/api-instances', () => ({
  adminApi: {
    previewPlanningEventCancellation: (...args: unknown[]) =>
      previewPlanningEventCancellation(...args),
    cancelPlanningEvent: (...args: unknown[]) => cancelPlanningEvent(...args),
    previewPlanningEventTimeBlockCancellation: (...args: unknown[]) =>
      previewPlanningEventTimeBlockCancellation(...args),
    cancelPlanningEventTimeBlock: (...args: unknown[]) =>
      cancelPlanningEventTimeBlock(...args),
  },
}));

interface ImpactInput {
  volunteerCount?: number;
  ministryCount?: number;
  openSwapRequestCount?: number;
}

/** Told Ministries, plus one that takes part and has nobody to tell. */
function ministryRows(names: string[]) {
  return [...names, 'Mídia'].map((ministryName) => ({
    ministryId: ministryName,
    ministryName,
    volunteerCount: ministryName === 'Mídia' ? 0 : 1,
  }));
}

function impact({
  volunteerCount = 3,
  ministryCount = 2,
  openSwapRequestCount = 1,
}: ImpactInput = {}) {
  return {
    scope: { kind: 'event' },
    eventId: 'event-1',
    eventTitle: 'Sunday',
    start: '2026-10-18T12:00:00.000Z',
    end: '2026-10-18T15:00:00.000Z',
    volunteerCount,
    ministryCount,
    ministries: ministryRows(['Kids', 'Louvor'].slice(0, ministryCount)),
    openSwapRequestCount,
  };
}

/** Every read the cancellation changes, seeded so invalidation shows. */
const READERS = [
  ['cycle-details', 'cycle-1'],
  ['cycles'],
  ['cycle-builder', 'cycle-1', 'm-1'],
  ['prepare-schedules'],
  ['notifications', 'u-1', 'c-1'],
  ['my-schedule', 'u-1', 'c-1'],
  ['availability-checks'],
];

interface OpenInput {
  queryClient?: QueryClient;
}

async function open({ queryClient }: OpenInput = {}) {
  const user = userEvent.setup();
  renderWithProviders(
    <TimezoneProvider churchTimezone="America/Sao_Paulo">
      <EventCancelDialog cycleId="cycle-1" eventId="event-1" title="Sunday" />
    </TimezoneProvider>,
    { queryClient },
  );
  await user.click(
    screen.getByRole('button', {
      name: m.event_cancel_action_label({ title: 'Sunday' }),
    }),
  );
  await waitForDialogFocus();
  return user;
}

const confirmButton = () =>
  screen.getByRole('button', { name: m.event_cancel_confirm() });

beforeEach(() => {
  previewPlanningEventCancellation.mockReset();
  cancelPlanningEvent.mockReset();
  previewPlanningEventTimeBlockCancellation.mockReset();
  cancelPlanningEventTimeBlock.mockReset();
  toastError.mockReset();
});

afterEach(() => overwriteGetLocale(() => 'pt-BR'));

describe('EventCancelDialog', () => {
  it('previews on open and shows who is told, the Ministries, the open requests and the warning', async () => {
    previewPlanningEventCancellation.mockResolvedValue(impact());

    await open();

    expect(previewPlanningEventCancellation).toHaveBeenCalledWith(
      'cycle-1',
      'event-1',
    );
    const shown = await screen.findByTestId('event-cancel-impact');
    expect(shown).toHaveTextContent(
      m.event_cancel_volunteers_other({ count: 3 }),
    );
    expect(shown).toHaveTextContent('Eles servem em Kids e Louvor.');
    expect(shown).not.toHaveTextContent('Mídia');
    expect(
      screen.queryByRole('button', { name: m.event_cancel_ministries_all() }),
    ).toBeNull();
    expect(shown).toHaveTextContent(m.event_cancel_swap_requests_one());
    expect(shown).toHaveTextContent(m.event_cancel_warning());
    expect(screen.getByText(/09:00/)).toBeInTheDocument();
  });

  it('names three Ministries in full', async () => {
    previewPlanningEventCancellation.mockResolvedValue({
      ...impact(),
      ministries: ministryRows(['Kids', 'Louvor', 'Recepção']),
    });

    await open();

    expect(await screen.findByTestId('event-cancel-impact')).toHaveTextContent(
      'Eles servem em Kids, Louvor e Recepção.',
    );
    expect(
      screen.queryByRole('button', { name: m.event_cancel_ministries_all() }),
    ).toBeNull();
  });

  it('counts the rest past three and lists all of them on request', async () => {
    previewPlanningEventCancellation.mockResolvedValue({
      ...impact(),
      ministries: ministryRows(['Kids', 'Louvor', 'Recepção', 'Som']),
    });

    const user = await open();

    const shown = await screen.findByTestId('event-cancel-impact');
    expect(shown).toHaveTextContent(
      'Eles servem em Kids, Louvor, Recepção e mais 1 ministério.',
    );
    await user.click(
      screen.getByRole('button', { name: m.event_cancel_ministries_all() }),
    );
    expect(shown).toHaveTextContent('Eles servem em 4 ministérios.');
    expect(
      within(shown)
        .getAllByRole('listitem')
        .map((row) => row.textContent),
    ).toEqual(expect.arrayContaining(['Kids', 'Louvor', 'Recepção', 'Som']));
  });

  it('shows a busy skeleton while the impact preview loads', async () => {
    previewPlanningEventCancellation.mockReturnValue(
      new Promise(() => undefined),
    );
    await open();
    const loading = await screen.findByRole('status', {
      name: m.event_cancel_loading(),
    });
    expect(loading).toHaveAttribute('aria-busy', 'true');
    await waitFor(() =>
      expect(loading.querySelector('[data-slot="skeleton"]')).not.toBeNull(),
    );
  });

  it('keeps confirm disabled until the pt-BR word is typed, in any case and spacing', async () => {
    previewPlanningEventCancellation.mockResolvedValue(impact());
    cancelPlanningEvent.mockResolvedValue(impact());
    const user = await open();
    await screen.findByTestId('event-cancel-impact');
    const field = screen.getByLabelText(
      m.event_cancel_confirm_label({ word: 'cancelar' }),
    );

    expect(confirmButton()).toBeDisabled();
    await user.type(field, 'cancel');
    expect(confirmButton()).toBeDisabled();
    await user.clear(field);
    await user.type(field, '  CANCELAR ');
    expect(confirmButton()).toBeEnabled();
    await user.click(confirmButton());

    expect(cancelPlanningEvent).toHaveBeenCalledWith('cycle-1', 'event-1', {
      confirmation: '  CANCELAR ',
    });
  });

  it('asks for the English word in English', async () => {
    overwriteGetLocale(() => 'en');
    previewPlanningEventCancellation.mockResolvedValue(impact());
    const user = await open();
    await screen.findByTestId('event-cancel-impact');

    await user.type(screen.getByLabelText('Type cancel to confirm'), 'Cancel');

    expect(screen.getByRole('button', { name: 'Cancel event' })).toBeEnabled();
  });

  it('still gates a zero-impact Event', async () => {
    previewPlanningEventCancellation.mockResolvedValue(
      impact({ volunteerCount: 0, ministryCount: 0, openSwapRequestCount: 0 }),
    );

    await open();

    const shown = await screen.findByTestId('event-cancel-impact');
    expect(shown).toHaveTextContent(m.event_cancel_volunteers_none());
    expect(shown).not.toHaveTextContent(m.event_cancel_swap_requests_one());
    expect(confirmButton()).toBeDisabled();
  });

  it('shows the actual result, then refreshes the Cycle, Schedules, notices and Volunteer reads on close', async () => {
    previewPlanningEventCancellation.mockResolvedValue(impact());
    // Recalculated: one more Volunteer than the preview.
    cancelPlanningEvent.mockResolvedValue(impact({ volunteerCount: 4 }));
    const queryClient = new QueryClient();
    for (const queryKey of READERS) queryClient.setQueryData(queryKey, {});
    const user = await open({ queryClient });
    await screen.findByTestId('event-cancel-impact');
    await user.type(
      screen.getByLabelText(m.event_cancel_confirm_label({ word: 'cancelar' })),
      'cancelar',
    );

    await user.click(confirmButton());

    expect(await screen.findByTestId('event-cancel-done')).toHaveTextContent(
      m.event_cancel_done_other({ count: 4 }),
    );
    expect(
      screen.queryByRole('button', { name: m.event_cancel_confirm() }),
    ).not.toBeInTheDocument();
    expect(queryClient.getQueryState(['cycles'])?.isInvalidated).toBe(false);
    // The corner X shares the pt-BR name; the footer button comes first.
    await user.click(
      screen.getAllByRole('button', { name: m.event_cancel_done_close() })[0],
    );
    for (const queryKey of READERS) {
      expect(queryClient.getQueryState(queryKey)?.isInvalidated).toBe(true);
    }
  });

  it('stays open while the cancellation is being saved, so its result is always shown', async () => {
    previewPlanningEventCancellation.mockResolvedValue(impact());
    let finish: (value: unknown) => void = () => undefined;
    cancelPlanningEvent.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const user = await open();
    await screen.findByTestId('event-cancel-impact');
    await user.type(
      screen.getByLabelText(m.event_cancel_confirm_label({ word: 'cancelar' })),
      'cancelar',
    );
    await user.click(confirmButton());

    expect(
      screen.getByRole('button', { name: m.event_cancel_keep() }),
    ).toBeDisabled();
    await user.keyboard('{Escape}');
    finish(impact());
    expect(await screen.findByTestId('event-cancel-done')).toBeVisible();
  });

  it('shows a localized refusal and keeps the dialog open for another try', async () => {
    previewPlanningEventCancellation.mockResolvedValue(impact());
    cancelPlanningEvent.mockRejectedValue(
      new AxiosError('Conflict', '409', undefined, undefined, {
        status: 409,
        data: {
          error: 'ADMIN_CANCELLATION_WINDOW_CLOSED',
          message: 'Já começou',
        },
      } as AxiosResponse),
    );
    const user = await open();
    await screen.findByTestId('event-cancel-impact');
    await user.type(
      screen.getByLabelText(m.event_cancel_confirm_label({ word: 'cancelar' })),
      'cancelar',
    );

    await user.click(confirmButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('Já começou');
    expect(screen.queryByTestId('event-cancel-done')).not.toBeInTheDocument();
    expect(
      within(screen.getByTestId('event-cancel-dialog')).getByRole('button', {
        name: m.event_cancel_confirm(),
      }),
    ).toBeInTheDocument();
  });

  it.each([
    ['preview', 'ADMIN_CANCELLATION_WINDOW_CLOSED'],
    ['confirm', 'ADMIN_CANCELLATION_WINDOW_CLOSED'],
    ['preview', 'ILLEGAL_STATE_TRANSITION'],
    ['confirm', 'ILLEGAL_STATE_TRANSITION'],
  ] as const)('refreshes the planning reads and keeps the reason when %s is refused with %s', async (step, code) => {
    const refusal = new AxiosError('Conflict', '409', undefined, undefined, {
      status: 409,
      data: { error: code, message: 'Já mudou' },
    } as AxiosResponse);
    if (step === 'preview') {
      previewPlanningEventCancellation.mockRejectedValue(refusal);
    } else {
      previewPlanningEventCancellation.mockResolvedValue(impact());
      cancelPlanningEvent.mockRejectedValue(refusal);
    }
    const queryClient = new QueryClient();
    for (const queryKey of READERS) queryClient.setQueryData(queryKey, {});
    const user = await open({ queryClient });
    if (step === 'confirm') {
      await screen.findByTestId('event-cancel-impact');
      await user.type(
        screen.getByLabelText(
          m.event_cancel_confirm_label({ word: 'cancelar' }),
        ),
        'cancelar',
      );
      await user.click(confirmButton());
    }

    expect(await screen.findByRole('alert')).toHaveTextContent('Já mudou');
    for (const queryKey of READERS) {
      expect(queryClient.getQueryState(queryKey)?.isInvalidated).toBe(true);
    }
    // The refresh drops the row's "Cancelar", so the reason outlives the dialog.
    expect(toastError).toHaveBeenCalledWith('Já mudou');
  });

  it('retries a failed preview from the same window', async () => {
    previewPlanningEventCancellation
      .mockRejectedValueOnce(new AxiosError('Network Error'))
      .mockResolvedValue(impact());
    const user = await open();

    const alert = await screen.findByTestId('event-cancel-preview-error');
    await user.click(
      within(alert).getByRole('button', { name: m.event_templates_retry() }),
    );

    expect(
      await screen.findByTestId('event-cancel-impact'),
    ).toBeInTheDocument();
    expect(previewPlanningEventCancellation).toHaveBeenCalledTimes(2);
  });

  it('shows the preview refusal, offering no confirm', async () => {
    previewPlanningEventCancellation.mockRejectedValue(
      new AxiosError('Conflict', '409', undefined, undefined, {
        status: 409,
        data: { error: 'ILLEGAL_STATE_TRANSITION', message: 'Não agendado' },
      } as AxiosResponse),
    );

    await open();

    expect(await screen.findByRole('alert')).toHaveTextContent('Não agendado');
    expect(
      screen.queryByRole('button', { name: m.event_cancel_confirm() }),
    ).not.toBeInTheDocument();
  });
});

describe('EventCancelDialog for one EventTimeBlock', () => {
  it.each([
    ['en', 'cancel', 'Cancel time block'],
    ['pt-BR', 'cancelar', 'Cancelar horário'],
  ] as const)('uses the nested endpoints and the %s word', async (locale, word, confirmName) => {
    overwriteGetLocale(() => locale);
    previewPlanningEventTimeBlockCancellation.mockResolvedValue(impact());
    cancelPlanningEventTimeBlock.mockResolvedValue(impact());
    const user = userEvent.setup();
    renderWithProviders(
      <TimezoneProvider churchTimezone="America/Sao_Paulo">
        <EventCancelDialog
          cycleId="cycle-1"
          eventId="event-1"
          eventTimeBlockId="block-1"
          title="Sunday · Service"
        />
      </TimezoneProvider>,
    );
    await user.click(
      screen.getByRole('button', {
        name: m.event_cancel_action_label({ title: 'Sunday · Service' }),
      }),
    );
    await waitForDialogFocus();
    await screen.findByTestId('event-cancel-impact');
    await user.type(
      screen.getByLabelText(m.event_cancel_confirm_label({ word })),
      word,
    );
    await user.click(screen.getByRole('button', { name: confirmName }));

    expect(previewPlanningEventTimeBlockCancellation).toHaveBeenCalledWith(
      'cycle-1',
      'event-1',
      'block-1',
    );
    expect(cancelPlanningEventTimeBlock).toHaveBeenCalledWith(
      'cycle-1',
      'event-1',
      'block-1',
      { confirmation: word },
    );
    expect(previewPlanningEventCancellation).not.toHaveBeenCalled();
    expect(cancelPlanningEvent).not.toHaveBeenCalled();
  });
});

describe('EventCancelDialog hidden option', () => {
  it.each([
    ['event', undefined, 'Ocultar evento cancelado'],
    ['time block', 'block-1', 'Ocultar horário cancelado'],
  ])('offers it unchecked for an %s and sends hidden only when ticked', async (_scope, eventTimeBlockId, label) => {
    const preview = eventTimeBlockId
      ? previewPlanningEventTimeBlockCancellation
      : previewPlanningEventCancellation;
    const cancel = eventTimeBlockId
      ? cancelPlanningEventTimeBlock
      : cancelPlanningEvent;
    preview.mockResolvedValue(impact());
    cancel.mockResolvedValue(impact());
    const user = userEvent.setup();
    renderWithProviders(
      <TimezoneProvider churchTimezone="America/Sao_Paulo">
        <EventCancelDialog
          cycleId="cycle-1"
          eventId="event-1"
          eventTimeBlockId={eventTimeBlockId}
          title="Sunday"
        />
      </TimezoneProvider>,
    );
    await user.click(
      screen.getByRole('button', {
        name: m.event_cancel_action_label({ title: 'Sunday' }),
      }),
    );
    await waitForDialogFocus();
    await screen.findByTestId('event-cancel-impact');
    const option = screen.getByRole('checkbox', { name: label });
    expect(option).not.toBeChecked();

    await user.click(option);
    await user.type(
      screen.getByLabelText(m.event_cancel_confirm_label({ word: 'cancelar' })),
      'cancelar',
    );
    await user.click(
      screen.getByRole('button', {
        name: eventTimeBlockId
          ? m.event_cancel_block_confirm()
          : m.event_cancel_confirm(),
      }),
    );

    const ids = eventTimeBlockId
      ? ['cycle-1', 'event-1', eventTimeBlockId]
      : ['cycle-1', 'event-1'];
    expect(cancel).toHaveBeenCalledWith(...ids, {
      confirmation: 'cancelar',
      hidden: true,
    });
  });
});

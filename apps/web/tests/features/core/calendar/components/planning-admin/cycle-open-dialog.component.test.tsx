import { m } from '@church/i18n/messages';
import { QueryClient, useQuery } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type AxiosResponse } from 'axios';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CycleOpenAction } from '@/features/core/calendar/components/planning-admin/cycle-open-dialog';
import { startHangingRefetch } from '@/tests/setup/refetch';
import { renderWithProviders } from '@/tests/setup/render';

const getCycleOpenSummary = vi.fn();
const openCycle = vi.fn();
const getCycle = vi.fn();

vi.mock('@/utils/api-instances', () => ({
  adminApi: {
    getCycleOpenSummary: (...args: unknown[]) => getCycleOpenSummary(...args),
    openCycle: (...args: unknown[]) => openCycle(...args),
    getCycle: (...args: unknown[]) => getCycle(...args),
  },
}));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

interface ConflictInput {
  error: string;
  message: string;
  invalidEvents?: { id: string; title: string }[];
}

function conflict(data: ConflictInput) {
  return new AxiosError('Conflict', '409', undefined, undefined, {
    status: 409,
    data,
  } as AxiosResponse);
}

interface RenderInput {
  eventCount?: number;
  queryClient?: QueryClient;
}

function render({ eventCount = 3, queryClient }: RenderInput = {}) {
  return renderWithProviders(
    <CycleOpenAction
      cycleId="cycle-1"
      cycleName="Outubro"
      eventCount={eventCount}
    />,
    { queryClient },
  );
}

async function openConfirmation({ queryClient }: RenderInput = {}) {
  const user = userEvent.setup();
  render({ queryClient });
  await user.click(screen.getByRole('button', { name: m.cycle_review_open() }));
  return user;
}

/** An active Cycle read, as on review: authoritative Open state removes Draft actions. */
function CycleReview() {
  const cycle = useQuery({
    queryKey: ['cycle-details', 'cycle-1'],
    queryFn: () => getCycle('cycle-1'),
  });
  return (
    <>
      <output data-testid="cycle-state">{cycle.data?.state}</output>
      {cycle.data?.state === 'draft' ? (
        <CycleOpenAction cycleId="cycle-1" cycleName="Outubro" eventCount={3} />
      ) : null}
    </>
  );
}

beforeEach(() => {
  getCycleOpenSummary.mockReset();
  openCycle.mockReset();
  getCycle.mockReset();
  getCycleOpenSummary.mockResolvedValue({
    eventCount: 3,
    prefilledMinistryCount: 1,
  });
});

describe('Open Cycle confirmation', () => {
  it('disables Open on an empty Draft and says why', () => {
    render({ eventCount: 0 });

    const button = screen.getByRole('button', { name: m.cycle_review_open() });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(m.error_empty_cycle());
  });

  it('explains the irreversible handoff with the Event and pre-filled Ministry counts', async () => {
    await openConfirmation();

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(
      m.cycle_open_title({ cycleName: 'Outubro' }),
    );
    expect(dialog).toHaveTextContent(m.cycle_open_irreversible());
    expect(
      await screen.findByText(m.cycle_open_events_other({ count: 3 })),
    ).toBeVisible();
    expect(screen.getByText(m.cycle_open_prefill_one())).toBeVisible();
    expect(getCycleOpenSummary).toHaveBeenCalledWith('cycle-1');
  });

  it('says only leaders of the Ministries that serve Volunteer Scheduling are told to prepare', async () => {
    await openConfirmation();

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(
      'Os líderes dos ministérios que atuam na Escala de voluntários são avisados para preparar.',
    );
    expect(m.cycle_open_irreversible({}, { locale: 'en' })).toMatch(
      / Leaders of the Ministries that serve Volunteer Scheduling are notified to prepare\.$/,
    );
  });

  it('waits for successful summary counts before enabling Open', async () => {
    let finishSummary: (value: {
      eventCount: number;
      prefilledMinistryCount: number;
    }) => void = () => {};
    getCycleOpenSummary.mockReturnValue(
      new Promise((resolve) => {
        finishSummary = resolve;
      }),
    );
    const user = await openConfirmation();
    const confirm = await screen.findByTestId('confirm-cycle-open-button');

    const loading = screen.getByRole('status', {
      name: m.cycle_open_summary_loading(),
    });
    expect(loading).toHaveAttribute('aria-busy', 'true');
    await waitFor(() =>
      expect(loading.querySelector('[data-slot="skeleton"]')).not.toBeNull(),
    );
    expect(confirm).toBeDisabled();
    await user.click(confirm);
    expect(openCycle).not.toHaveBeenCalled();

    finishSummary({ eventCount: 3, prefilledMinistryCount: 1 });
    expect(await screen.findByTestId('cycle-open-summary')).toBeVisible();
    await waitFor(() => expect(confirm).toBeEnabled());
    expect(openCycle).not.toHaveBeenCalled();
  });

  it.each([
    {
      failure: 'Axios network',
      error: new AxiosError('Network Error', 'ERR_NETWORK'),
    },
    {
      failure: 'Axios server',
      error: new AxiosError(
        'Unavailable',
        'ERR_BAD_RESPONSE',
        undefined,
        undefined,
        { status: 503, data: {} } as AxiosResponse,
      ),
    },
    { failure: 'non-Axios', error: new Error('offline') },
  ])('keeps Open disabled after a $failure summary failure and offers retry', async ({
    error,
  }) => {
    let finishSummary: (value: {
      eventCount: number;
      prefilledMinistryCount: number;
    }) => void = () => {};
    getCycleOpenSummary.mockRejectedValueOnce(error).mockReturnValueOnce(
      new Promise((resolve) => {
        finishSummary = resolve;
      }),
    );
    const user = await openConfirmation();
    const alert = await screen.findByTestId('cycle-open-summary-error');
    const confirm = screen.getByTestId('confirm-cycle-open-button');
    expect(alert).toHaveTextContent(m.cycle_open_summary_error());
    expect(confirm).toBeDisabled();
    await user.click(confirm);
    expect(openCycle).not.toHaveBeenCalled();

    await user.click(
      within(alert).getByRole('button', { name: m.event_templates_retry() }),
    );
    expect(confirm).toBeDisabled();
    expect(openCycle).not.toHaveBeenCalled();
    finishSummary({ eventCount: 3, prefilledMinistryCount: 1 });
    expect(await screen.findByTestId('cycle-open-summary')).toBeVisible();
    await waitFor(() => expect(confirm).toBeEnabled());
    expect(getCycleOpenSummary).toHaveBeenCalledTimes(2);
    await user.click(confirm);
    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument(),
    );
    expect(openCycle).toHaveBeenCalledTimes(1);
  });

  it('does nothing when dismissed', async () => {
    const user = await openConfirmation();

    await user.click(
      await screen.findByRole('button', { name: m.cycle_open_cancel() }),
    );

    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument(),
    );
    expect(openCycle).not.toHaveBeenCalled();
  });

  it('submits once while pending, then reports success and closes', async () => {
    let finish: () => void = () => {};
    openCycle.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    const user = await openConfirmation();
    const confirm = await screen.findByTestId('confirm-cycle-open-button');

    await user.click(confirm);
    await user.click(confirm);

    expect(confirm).toBeDisabled();
    expect(confirm).toHaveTextContent(m.cycle_review_opening());
    expect(openCycle).toHaveBeenCalledTimes(1);
    finish();
    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument(),
    );
    expect(toast.success).toHaveBeenCalledWith(m.cycle_open_success());
  });

  it('refreshes the Cycle and every Prepare read after Open, and leaves the builder alone', async () => {
    const queryClient = new QueryClient();
    const refreshed = [
      ['cycle-details', 'cycle-1'],
      ['cycles'],
      ['prepare-schedules', 'one', 'm-1', 'cycle-1'],
      ['prepare-cycle-participation', 'm-1', 'cycle-1'],
      ['prepare-ask-preview', 'm-1', 'cycle-1'],
      ['prepare-role-catalog', 'm-1'],
    ];
    const untouched = [['cycle-builder', 'cycle-1', 'm-1'], ['usual-setup']];
    for (const queryKey of [...refreshed, ...untouched]) {
      queryClient.setQueryData(queryKey, {});
    }
    openCycle.mockResolvedValue(undefined);
    const user = await openConfirmation({ queryClient });

    await user.click(await screen.findByTestId('confirm-cycle-open-button'));

    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument(),
    );
    const isStale = (queryKey: string[]) =>
      queryClient.getQueryState(queryKey)?.isInvalidated;
    expect(refreshed.map(isStale)).toEqual(refreshed.map(() => true));
    expect(untouched.map(isStale)).toEqual(untouched.map(() => false));
  });

  it('keeps the confirmation after a failure so the admin can retry', async () => {
    openCycle.mockRejectedValueOnce(new Error('network'));
    openCycle.mockResolvedValueOnce(undefined);
    const user = await openConfirmation();
    const confirm = await screen.findByTestId('confirm-cycle-open-button');

    await user.click(confirm);

    expect(await screen.findByTestId('cycle-open-error')).toHaveTextContent(
      m.cycle_open_failed(),
    );
    await user.click(confirm);
    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument(),
    );
    expect(openCycle).toHaveBeenCalledTimes(2);
  });

  it('refreshes the authoritative state on a refusal and names the Events to repair', async () => {
    const message = m.error_invalid_cycle_events();
    openCycle.mockRejectedValue(
      conflict({
        error: 'INVALID_CYCLE_EVENTS',
        message,
        invalidEvents: [{ id: 'event-9', title: 'Retiro antigo' }],
      }),
    );
    const user = await openConfirmation();

    await user.click(await screen.findByTestId('confirm-cycle-open-button'));

    const error = await screen.findByTestId('cycle-open-error');
    expect(error).toHaveTextContent(message);
    expect(error).toHaveTextContent('Retiro antigo');
    expect(screen.getByRole('alertdialog')).toBeVisible();
    await waitFor(() => expect(getCycleOpenSummary).toHaveBeenCalledTimes(2));
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('refreshes an authoritative Open Cycle after a summary conflict without opening or reporting success', async () => {
    getCycle
      .mockResolvedValueOnce({ state: 'draft' })
      .mockResolvedValue({ state: 'open' });
    getCycleOpenSummary.mockRejectedValue(
      conflict({
        error: 'ILLEGAL_STATE_TRANSITION',
        message: m.error_illegal_state_transition(),
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<CycleReview />);
    await user.click(await screen.findByTestId('open-cycle-button'));

    await waitFor(() =>
      expect(screen.getByTestId('cycle-state')).toHaveTextContent('open'),
    );
    expect(getCycle).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId('open-cycle-button')).not.toBeInTheDocument();
    expect(openCycle).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('shows a refused summary, such as an already-Open Cycle, from the server', async () => {
    const message = m.error_illegal_state_transition();
    getCycleOpenSummary.mockRejectedValue(
      conflict({ error: 'ILLEGAL_STATE_TRANSITION', message }),
    );

    await openConfirmation();

    expect(await screen.findByTestId('cycle-open-error')).toHaveTextContent(
      message,
    );
  });
});

describe('Open Cycle summary refetch', () => {
  it('keeps the counts on screen while the summary refetches', async () => {
    const queryClient = new QueryClient();
    const user = userEvent.setup();
    renderWithProviders(
      <CycleOpenAction cycleId="cycle-1" cycleName="Outubro" eventCount={3} />,
      { queryClient },
    );
    await user.click(
      screen.getByRole('button', { name: m.cycle_review_open() }),
    );
    expect(
      await screen.findByText(m.cycle_open_events_other({ count: 3 })),
    ).toBeVisible();

    await startHangingRefetch({ queryClient, read: getCycleOpenSummary });

    expect(
      screen.getByText(m.cycle_open_events_other({ count: 3 })),
    ).toBeVisible();
    expect(
      screen.queryByRole('status', { name: m.cycle_open_summary_loading() }),
    ).toBeNull();
  });
});

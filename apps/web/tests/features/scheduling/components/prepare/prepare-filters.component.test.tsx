import { m } from '@church/i18n/messages';
import { parseTimeOfDay } from '@lunalabs/time';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PrepareFilters } from '@/features/scheduling/components/prepare/prepare-filters';
import { renderWithProviders } from '@/tests/setup/render';
import { fillTimeOfDayField } from '@/tests/setup/time-of-day';

describe('PrepareFilters (US3/T020, mode select + single start/end pair)', () => {
  it('commits the typed name once typing pauses, not per keystroke', async () => {
    const onNameQueryChange = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(
      <PrepareFilters
        nameQuery=""
        onNameQueryChange={onNameQueryChange}
        timeWindowFilter={{ mode: 'starts' }}
        onTimeWindowFilterChange={vi.fn()}
      />,
    );

    await user.type(screen.getByTestId('prepare-name-filter'), 'greet');

    expect(screen.getByTestId('prepare-name-filter')).toHaveValue('greet');
    await waitFor(() => expect(onNameQueryChange).toHaveBeenCalledTimes(1));
    expect(onNameQueryChange).toHaveBeenCalledWith('greet');
  });

  it('switches mode via the select', async () => {
    const onTimeWindowFilterChange = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(
      <PrepareFilters
        nameQuery=""
        onNameQueryChange={vi.fn()}
        timeWindowFilter={{
          mode: 'starts',
          start: parseTimeOfDay({ value: '09:00' }),
        }}
        onTimeWindowFilterChange={onTimeWindowFilterChange}
      />,
    );

    await user.click(screen.getByTestId('prepare-time-mode-filter'));
    await user.click(
      await screen.findByRole('option', { name: m.prepare_filter_between() }),
    );

    expect(onTimeWindowFilterChange).toHaveBeenCalledWith({
      mode: 'within',
      start: '09:00',
    });
  });

  it('updates the start time without touching mode or end', async () => {
    const onTimeWindowFilterChange = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(
      <PrepareFilters
        nameQuery=""
        onNameQueryChange={vi.fn()}
        timeWindowFilter={{
          mode: 'ends',
          end: parseTimeOfDay({ value: '20:00' }),
        }}
        onTimeWindowFilterChange={onTimeWindowFilterChange}
      />,
    );

    await fillTimeOfDayField({
      user,
      field: screen.getByTestId('prepare-time-start-filter'),
      time: '09:00',
    });

    const lastCall =
      onTimeWindowFilterChange.mock.calls[
        onTimeWindowFilterChange.mock.calls.length - 1
      ];
    expect(lastCall[0]).toMatchObject({ mode: 'ends', end: '20:00' });
    expect(lastCall[0].start).toBe('09:00');
  });

  it('updates the end time without touching mode or start', async () => {
    const onTimeWindowFilterChange = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(
      <PrepareFilters
        nameQuery=""
        onNameQueryChange={vi.fn()}
        timeWindowFilter={{
          mode: 'within',
          start: parseTimeOfDay({ value: '09:00' }),
        }}
        onTimeWindowFilterChange={onTimeWindowFilterChange}
      />,
    );

    await fillTimeOfDayField({
      user,
      field: screen.getByTestId('prepare-time-end-filter'),
      time: '17:00',
    });

    const lastCall =
      onTimeWindowFilterChange.mock.calls[
        onTimeWindowFilterChange.mock.calls.length - 1
      ];
    expect(lastCall[0]).toMatchObject({ mode: 'within', start: '09:00' });
    expect(lastCall[0].end).toBe('17:00');
  });

  it('shows a clear control only once a time is set, and clearing drops just that side', async () => {
    const onTimeWindowFilterChange = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(
      <PrepareFilters
        nameQuery=""
        onNameQueryChange={vi.fn()}
        timeWindowFilter={{
          mode: 'within',
          start: parseTimeOfDay({ value: '09:00' }),
        }}
        onTimeWindowFilterChange={onTimeWindowFilterChange}
      />,
    );

    expect(
      screen.getByTestId('prepare-time-start-filter-clear'),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('prepare-time-end-filter-clear'),
    ).not.toBeInTheDocument();

    await user.click(screen.getByTestId('prepare-time-start-filter-clear'));

    expect(onTimeWindowFilterChange).toHaveBeenLastCalledWith({
      mode: 'within',
      start: undefined,
    });
  });

  it('renders exactly one mode select and one start/end pair, not two independent ranges', () => {
    renderWithProviders(
      <PrepareFilters
        nameQuery=""
        onNameQueryChange={vi.fn()}
        timeWindowFilter={{ mode: 'starts' }}
        onTimeWindowFilterChange={vi.fn()}
      />,
    );

    expect(screen.getAllByRole('combobox')).toHaveLength(1);
    expect(
      within(screen.getByTestId('prepare-time-start-filter')).getAllByRole(
        'spinbutton',
      ),
    ).toHaveLength(2);
    expect(
      within(screen.getByTestId('prepare-time-end-filter')).getAllByRole(
        'spinbutton',
      ),
    ).toHaveLength(2);
  });
});

it('localizes the name and time filter labels', () => {
  renderWithProviders(
    <PrepareFilters
      nameQuery=""
      onNameQueryChange={vi.fn()}
      timeWindowFilter={{ mode: 'starts' }}
      onTimeWindowFilterChange={vi.fn()}
    />,
  );
  expect(screen.getByLabelText(m.prepare_filter_name())).toBeVisible();
  expect(screen.getByText(m.prepare_filter_time())).toBeVisible();
});

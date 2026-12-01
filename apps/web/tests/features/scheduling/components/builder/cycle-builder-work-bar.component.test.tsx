import { m } from '@church/i18n/messages';
import { overwriteGetLocale } from '@church/i18n/runtime';
import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  CycleBuilderWorkBar,
  EscalaMeter,
} from '@/features/scheduling/components/builder/cycle-builder-work-bar';
import type { CycleStaffingSummary } from '@/features/scheduling/utils/builder/cycle-builder-staffing.utils';

beforeEach(() => overwriteGetLocale(() => 'en'));

const staffing: CycleStaffingSummary = {
  filled: 42,
  coveredPlaces: 42,
  required: 48,
  percent: 88,
  shiftsBelowTarget: 6,
};

interface MeterProps {
  staffing: CycleStaffingSummary;
}

/** The meter row's visible words: its title, value and note, without the track. */
function meterText(meter: HTMLElement) {
  const [title, , value, note] = Array.from(meter.children);
  return [title, value, note].map((cell) => cell?.textContent).join('');
}

/** The work bar with no actions: only the Vagas meter. */
function Meter({ staffing }: MeterProps) {
  return (
    <CycleBuilderWorkBar
      meters={<EscalaMeter staffing={staffing} />}
      actions={[]}
      compact={false}
    />
  );
}

describe('Vagas meter', () => {
  it('sits in the action row, named Places', () => {
    render(<Meter staffing={staffing} />);

    const meter = within(
      screen.getByTestId('cycle-builder-work-bar'),
    ).getByTestId('cycle-builder-progress');
    expect(meter).toBeVisible();
    expect(
      within(meter).getByRole('progressbar', {
        name: m.builder_meter_places(),
      }),
    ).toBeVisible();
  });

  it('shows the short ratio, with the full sentence as the bar value', () => {
    render(<Meter staffing={staffing} />);

    const progress = screen.getByTestId('cycle-builder-progress');
    expect(meterText(progress)).toBe('Places42/48');
    expect(meterText(progress)).not.toContain('%');
    const bar = within(progress).getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '88');
    expect(bar).toHaveAttribute('aria-valuetext', '42 of 48 places filled');
  });

  it('singularises the one-place sentence and caps a full cycle at 100', () => {
    const { rerender } = render(
      <Meter
        staffing={{ ...staffing, coveredPlaces: 1, required: 1, percent: 100 }}
      />,
    );

    expect(
      within(screen.getByTestId('cycle-builder-progress')).getByRole(
        'progressbar',
      ),
    ).toHaveAttribute('aria-valuetext', '1 of 1 place filled');

    rerender(
      <Meter
        staffing={{
          filled: 50,
          coveredPlaces: 48,
          required: 48,
          percent: 104,
          shiftsBelowTarget: 0,
        }}
      />,
    );

    const progress = screen.getByTestId('cycle-builder-progress');
    expect(meterText(progress)).toBe('Places48/48');
    expect(within(progress).getByRole('progressbar')).toHaveAttribute(
      'aria-valuenow',
      '100',
    );
  });

  it('colours the bar by the staffing state, on a track that still shows when empty', () => {
    const { rerender } = render(<Meter staffing={staffing} />);
    const bar = () =>
      within(screen.getByTestId('cycle-builder-progress')).getByRole(
        'progressbar',
        { name: m.builder_meter_places() },
      );
    const indicator = () =>
      bar().querySelector('[data-slot="progress-indicator"]');
    const track = () => bar().querySelector('[data-slot="progress-track"]');

    expect(indicator()).toHaveClass('bg-meter-warning');
    expect(bar()).toHaveAttribute('aria-valuetext', '42 of 48 places filled');

    rerender(
      <Meter staffing={{ ...staffing, coveredPlaces: 0, percent: 0 }} />,
    );
    expect(indicator()).toHaveClass('bg-meter-danger');
    expect(bar()).toHaveAttribute('aria-valuenow', '0');
    expect(bar()).toHaveAttribute('aria-valuetext', '0 of 48 places filled');
    // The page's muted tone vanishes on the background; the border tone shows.
    expect(track()).toHaveClass('bg-border');
    expect(track()).not.toHaveClass('bg-muted');
  });

  it('says there are no places, with no ratio, for a cycle that asks for nobody', () => {
    render(
      <Meter
        staffing={{
          filled: 0,
          coveredPlaces: 0,
          required: 0,
          percent: 0,
          shiftsBelowTarget: 0,
        }}
      />,
    );

    const progress = screen.getByTestId('cycle-builder-progress');
    expect(meterText(progress)).toBe('Placesno places');
    expect(meterText(progress)).not.toContain('0/0');
    expect(within(progress).getByRole('progressbar')).toHaveAttribute(
      'aria-valuetext',
      'No staffing required yet',
    );
  });
});

it('renders the Vagas meter and its sentences in Portuguese', () => {
  overwriteGetLocale(() => 'pt-BR');
  try {
    const { rerender } = render(<Meter staffing={staffing} />);
    const bar = () =>
      within(screen.getByTestId('cycle-builder-progress')).getByRole(
        'progressbar',
        { name: 'Vagas' },
      );
    expect(meterText(screen.getByTestId('cycle-builder-progress'))).toBe(
      'Vagas42/48',
    );
    expect(bar()).toHaveAttribute(
      'aria-valuetext',
      '42 de 48 vagas preenchidas',
    );
    rerender(
      <Meter staffing={{ ...staffing, coveredPlaces: 1, required: 1 }} />,
    );
    expect(bar()).toHaveAttribute('aria-valuetext', '1 de 1 vaga preenchida');
    rerender(
      <Meter
        staffing={{ ...staffing, coveredPlaces: 0, required: 0, percent: 0 }}
      />,
    );
    expect(meterText(screen.getByTestId('cycle-builder-progress'))).toBe(
      'Vagassem vagas',
    );
  } finally {
    overwriteGetLocale(() => 'en');
  }
});

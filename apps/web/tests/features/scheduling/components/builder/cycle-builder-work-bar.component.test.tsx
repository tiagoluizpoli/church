import { m } from '@church/i18n/messages';
import { overwriteGetLocale } from '@church/i18n/runtime';
import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { CycleBuilderWorkBar } from '@/features/scheduling/components/builder/cycle-builder-work-bar';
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

/** The work bar with no actions: only the Escala meter. */
function Meter({ staffing }: MeterProps) {
  return (
    <CycleBuilderWorkBar staffing={staffing} actions={[]} compact={false} />
  );
}

describe('Escala meter', () => {
  it('names the Escala column', () => {
    render(<Meter staffing={staffing} />);

    expect(
      within(
        screen.getByRole('region', { name: m.builder_work_schedule_title() }),
      ).getByTestId('cycle-builder-progress'),
    ).toBeVisible();
  });

  it('carries the session progress signal and what is still open', () => {
    render(<Meter staffing={staffing} />);

    const progress = screen.getByTestId('cycle-builder-progress');
    expect(progress).toHaveTextContent('42 of 48 places filled');
    expect(progress).toHaveTextContent('88%');
    expect(progress).toHaveTextContent('6 shifts are below target');
  });

  it('singularises the one-shift case and reports a finished cycle', () => {
    const { rerender } = render(
      <Meter staffing={{ ...staffing, shiftsBelowTarget: 1 }} />,
    );

    expect(screen.getByTestId('cycle-builder-progress')).toHaveTextContent(
      '1 shift is below target',
    );

    rerender(
      <Meter
        staffing={{
          filled: 48,
          coveredPlaces: 48,
          required: 48,
          percent: 100,
          shiftsBelowTarget: 0,
        }}
      />,
    );

    expect(screen.getByTestId('cycle-builder-progress')).toHaveTextContent(
      'Every included shift is at target',
    );
  });

  it('does not render a percentage for a cycle that asks for nobody', () => {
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
    expect(progress).toHaveTextContent('No staffing required yet');
    expect(progress).not.toHaveTextContent('0%');
  });
});

it('renders staffing totals and singular and plural gaps in Portuguese', () => {
  overwriteGetLocale(() => 'pt-BR');
  try {
    const { rerender } = render(
      <Meter staffing={{ ...staffing, shiftsBelowTarget: 1 }} />,
    );
    expect(screen.getByTestId('cycle-builder-progress')).toHaveTextContent(
      '42 de 48 vagas preenchidas',
    );
    expect(screen.getByTestId('cycle-builder-progress')).toHaveTextContent(
      '1 turno abaixo da meta',
    );
    rerender(<Meter staffing={staffing} />);
    expect(screen.getByTestId('cycle-builder-progress')).toHaveTextContent(
      '6 turnos abaixo da meta',
    );
    rerender(
      <Meter staffing={{ ...staffing, coveredPlaces: 1, required: 1 }} />,
    );
    expect(screen.getByTestId('cycle-builder-progress')).toHaveTextContent(
      '1 de 1 vaga preenchida',
    );
  } finally {
    overwriteGetLocale(() => 'en');
  }
});

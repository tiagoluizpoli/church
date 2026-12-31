import { overwriteGetLocale } from '@church/i18n/runtime';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  CycleBuilderHeader,
  formatCycleDateRange,
} from '@/features/scheduling/components/builder/cycle-builder-header';
import type { CycleCountsSummary } from '@/features/scheduling/utils/builder/cycle-builder-staffing.utils.types';

beforeEach(() => overwriteGetLocale(() => 'en'));

const counts: CycleCountsSummary = {
  eventCount: 5,
  eventTimeBlockCount: 5,
  shiftCount: 8,
  assignedCount: 42,
};

describe('formatCycleDateRange (B-4)', () => {
  it('reads a cycle window as dates, not instants', () => {
    expect(
      formatCycleDateRange({
        startDate: '2026-08-01',
        endDate: '2026-08-31',
      }),
    ).toBe('01/08 – 31/08/2026');
  });

  it('says nothing when either boundary is missing', () => {
    expect(formatCycleDateRange({ startDate: '2026-08-01' })).toBeUndefined();
    expect(formatCycleDateRange({})).toBeUndefined();
  });
});

describe('CycleBuilderHeader (B-4)', () => {
  it('titles the board with the cycle it is building, not a slogan', () => {
    render(
      <CycleBuilderHeader
        cycleName="Julho 2026"
        cycleStartDate="2026-07-01"
        cycleEndDate="2026-07-31"
        counts={counts}
      />,
    );

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Julho 2026',
    );
    expect(screen.getByText('01/07 – 31/07/2026')).toBeVisible();
    // The banned tiny colored eyebrow and the landing-page promise are gone.
    expect(
      screen.queryByText(/Map the cycle, then place with confidence/),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Cycle board')).not.toBeInTheDocument();
  });

  it('names the Ministry beside the cycle', () => {
    render(
      <CycleBuilderHeader
        ministryName="Kids"
        cycleName="Julho 2026"
        counts={counts}
      />,
    );

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Schedule · Kids · Julho 2026',
    );
  });

  it('falls back to a plain description when the cycle has no dates set', () => {
    render(<CycleBuilderHeader cycleName="Julho 2026" counts={counts} />);

    expect(screen.getByText('No dates set for this cycle yet.')).toBeVisible();
  });

  it('gives the background refetch a home beside the dates', () => {
    render(<CycleBuilderHeader counts={counts} syncedAt={Date.now()} />);

    expect(screen.getByTestId('cycle-builder-synced-at')).toHaveTextContent(
      'Synced just now',
    );
  });

  it('surfaces the cycle inventory counters', () => {
    render(<CycleBuilderHeader cycleName="Julho 2026" counts={counts} />);

    expect(screen.getByTestId('cycle-builder-event-count')).toHaveTextContent(
      '5',
    );
    expect(
      screen.getByTestId('cycle-builder-event-time-block-count'),
    ).toHaveTextContent('5');
    expect(screen.getByTestId('cycle-builder-shift-count')).toHaveTextContent(
      '8',
    );
    expect(
      screen.getByTestId('cycle-builder-assigned-count'),
    ).toHaveTextContent('42');
  });
});

import { m } from '@church/i18n/messages';
import { parseInstant, setTestClock } from '@lunalabs/time';
import { cleanup, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ShiftLiveStatus } from '@/features/scheduling/components/home/shift-live-status';

// Sunday 11 October 2026, 10:30–12:00 in São Paulo.
const SHIFT = {
  startTime: '2026-10-11T13:30:00.000Z',
  endTime: '2026-10-11T15:00:00.000Z',
  timeZone: 'America/Sao_Paulo',
};

function renderAt(instant: string) {
  setTestClock({ instant: parseInstant({ value: instant }) });
  return render(<ShiftLiveStatus {...SHIFT} />);
}

describe('ShiftLiveStatus', () => {
  it('counts the days while the shift is days away', () => {
    renderAt('2026-10-08T12:00:00.000Z');
    expect(screen.getByText(m.home_live_in())).toBeVisible();
    expect(screen.getByText(m.home_live_days())).toBeVisible();
  });

  it('names the weekday only when it can mean one day', () => {
    const weekdayAt = /às 10:30/;
    renderAt('2026-09-07T12:00:00.000Z'); // 34 days before
    expect(screen.queryByText(weekdayAt)).not.toBeInTheDocument();
    cleanup();
    renderAt('2026-10-05T12:00:00.000Z'); // 6 days before
    expect(screen.getByText(weekdayAt)).toBeVisible();
  });

  it('says tomorrow with the start time the day before', () => {
    renderAt('2026-10-10T12:00:00.000Z');
    expect(screen.getByText(m.home_live_tomorrow())).toBeVisible();
    expect(screen.getByText('10:30')).toBeVisible();
  });

  it('counts down on the day itself', () => {
    renderAt('2026-10-11T12:00:00.000Z');
    expect(
      screen.getByText(new RegExp(`^${m.home_live_today()} · `)),
    ).toBeVisible();
  });

  // The clock decides, not the server's state: a stored copy may still say "upcoming".
  it('shows the ring once the shift has started', () => {
    renderAt('2026-10-11T14:15:00.000Z');
    expect(screen.getByRole('progressbar')).toHaveAttribute(
      'aria-valuenow',
      '50',
    );
  });

  it('shows nothing once the shift has ended', () => {
    const { container } = renderAt('2026-10-11T15:00:00.000Z');
    expect(container).toBeEmptyDOMElement();
  });
});

import { describe, expect, it } from 'vitest';
import { dueRangeNotices } from '@/modules/billing/domain/services/pricing/range-notice';

const RATIO = 0.9;
const FIRST = { position: 1, from: 0, upTo: 150 };
const SECOND = { position: 2, from: 151, upTo: 500 };
const THIRD = { position: 3, from: 501, upTo: 1000 };

interface DueInput {
  highest: number;
  lastMonthHighest?: number | null;
  sent?: string[];
}

const due = ({ highest, lastMonthHighest = null, sent = [] }: DueInput) =>
  dueRangeNotices({
    highest,
    lastMonthHighest,
    sent,
    approachingRatio: RATIO,
  });

describe('the Member Range notices due after a count', () => {
  it('warns when the highest reaches 90% of its Range’s upper boundary, naming the next Range', () => {
    expect(due({ highest: 134 })).toEqual([]);
    expect(due({ highest: 135 })).toEqual([
      { kind: 'approaching', key: 'approaching:1', nextRange: SECOND },
    ]);
    expect(due({ highest: 450, lastMonthHighest: 450 })).toEqual([
      { kind: 'approaching', key: 'approaching:2', nextRange: THIRD },
    ]);
  });

  it('never warns in the last Range, which has no upper boundary', () => {
    expect(due({ highest: 9000, lastMonthHighest: 9000 })).toEqual([]);
  });

  it('says the Range was crossed when the highest is in a higher Range than last month’s', () => {
    expect(due({ highest: 151, lastMonthHighest: 140 })).toEqual([
      {
        kind: 'crossed',
        key: 'crossed:2',
        memberRange: SECOND,
        previousRange: FIRST,
      },
    ]);
    expect(due({ highest: 151, lastMonthHighest: 151 })).toEqual([]);
  });

  it('never says "crossed" in a Church’s first month', () => {
    expect(due({ highest: 600 })).toEqual([]);
  });

  it('sends both when the count crosses into a Range and nears its end at once', () => {
    expect(due({ highest: 460, lastMonthHighest: 100 })).toEqual([
      {
        kind: 'crossed',
        key: 'crossed:2',
        memberRange: SECOND,
        previousRange: FIRST,
      },
      { kind: 'approaching', key: 'approaching:2', nextRange: THIRD },
    ]);
  });

  it('sends each once per Range a month', () => {
    expect(due({ highest: 140, sent: ['approaching:1'] })).toEqual([]);
    expect(
      due({
        highest: 470,
        lastMonthHighest: 100,
        sent: ['approaching:1', 'crossed:2', 'approaching:2'],
      }),
    ).toEqual([]);
    // A new Range in the same month is told again.
    expect(
      due({ highest: 600, lastMonthHighest: 100, sent: ['crossed:2'] }),
    ).toEqual([
      {
        kind: 'crossed',
        key: 'crossed:3',
        memberRange: THIRD,
        previousRange: FIRST,
      },
    ]);
  });

  it('never says "crossed" on a drop below last month’s highest, but warns near this month’s Range’s end', () => {
    expect(due({ highest: 460, lastMonthHighest: 600 })).toEqual([
      { kind: 'approaching', key: 'approaching:2', nextRange: THIRD },
    ]);
    expect(due({ highest: 140, lastMonthHighest: 160 })).toEqual([
      { kind: 'approaching', key: 'approaching:1', nextRange: SECOND },
    ]);
    expect(due({ highest: 400, lastMonthHighest: 700 })).toEqual([]);
  });
});

import { millisecondsBetween, parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import type { MinistryParticipationId } from '@/modules/scheduling/domain/branded-ids/ministry-participation-id';
import type { Shift } from '@/modules/scheduling/domain/entities/shift';
import { InvalidShiftSplitError } from '@/modules/scheduling/domain/errors/invalid-shift-split';
import { ShiftOutOfBoundsError } from '@/modules/scheduling/domain/errors/shift-out-of-bounds';
import { ShiftSplitter } from '@/modules/scheduling/domain/services/scheduling/shift-splitter';
import type { ShiftSplitStrategy } from '@/modules/scheduling/domain/services/scheduling/shift-splitter.types';

const churchId = '11111111-1111-4111-8111-111111111111' as ChurchId;
const participationId =
  '55555555-5555-4555-8555-555555555555' as MinistryParticipationId;

const eventTimeBlock = {
  id: '66666666-6666-4666-8666-666666666666' as EventTimeBlockId,
  startTime: parseInstant({ value: '2026-08-02T09:00:00.000Z' }),
  endTime: parseInstant({ value: '2026-08-02T12:00:00.000Z' }),
};

const splitter = new ShiftSplitter();

function split(strategy: ShiftSplitStrategy): Shift[] {
  return splitter.split({
    churchId,
    participationId,
    eventTimeBlock,
    strategy,
  });
}

interface AssertExactTilingInput {
  shifts: Shift[];
}

function assertExactTiling({ shifts }: AssertExactTilingInput): void {
  expect(shifts[0]?.startTime).toEqual(eventTimeBlock.startTime);
  expect(shifts[shifts.length - 1]?.endTime).toEqual(eventTimeBlock.endTime);

  for (let index = 1; index < shifts.length; index += 1) {
    expect(shifts[index]?.startTime).toEqual(shifts[index - 1]?.endTime);
  }
}

describe('ShiftSplitter (DL1-SS)', () => {
  it('DL1-SS-01 splits equally into N shifts covering the event time block exactly', () => {
    const shifts = split({ kind: 'equal-n', n: 3 });

    expect(shifts).toHaveLength(3);
    assertExactTiling({ shifts });

    const spanMs = shifts.map((shift) =>
      millisecondsBetween({ start: shift.startTime, end: shift.endTime }),
    );
    expect(spanMs).toEqual([3_600_000, 3_600_000, 3_600_000]);
  });

  it('DL1-SS-02 N=1 yields a single shift equal to the whole event time block', () => {
    const shifts = split({ kind: 'equal-n', n: 1 });

    expect(shifts).toHaveLength(1);
    expect(shifts[0]?.startTime).toEqual(eventTimeBlock.startTime);
    expect(shifts[0]?.endTime).toEqual(eventTimeBlock.endTime);
  });

  it('DL1-SS-03 final shift absorbs the remainder when span is not divisible (CL-014)', () => {
    // 3h = 10_800_000 ms over 7 shifts → base 1_542_857 ms, remainder 1 ms
    const shifts = split({ kind: 'equal-n', n: 7 });

    expect(shifts).toHaveLength(7);
    assertExactTiling({ shifts });

    const baseSpan = shifts[0]
      ? millisecondsBetween({
          start: shifts[0].startTime,
          end: shifts[0].endTime,
        })
      : 0;
    const finalSpan = shifts[6]
      ? millisecondsBetween({
          start: shifts[6].startTime,
          end: shifts[6].endTime,
        })
      : 0;

    expect(baseSpan).toBe(Math.floor(10_800_000 / 7));
    expect(finalSpan).toBe(10_800_000 - baseSpan * 6);
    expect(finalSpan).toBeGreaterThanOrEqual(baseSpan);
  });

  it('DL1-SS-04 rejects N = 0 and negative N', () => {
    expect(() => split({ kind: 'equal-n', n: 0 })).toThrow(
      InvalidShiftSplitError,
    );
    expect(() => split({ kind: 'equal-n', n: -2 })).toThrow(
      InvalidShiftSplitError,
    );
  });

  it('rejects a split count too high for the event time block duration', () => {
    const shortEventTimeBlock = {
      id: eventTimeBlock.id,
      startTime: parseInstant({ value: '2026-08-02T09:00:00.000Z' }),
      endTime: parseInstant({ value: '2026-08-02T09:00:00.001Z' }),
    };

    expect(() =>
      splitter.split({
        churchId,
        participationId,
        eventTimeBlock: shortEventTimeBlock,
        strategy: { kind: 'equal-n', n: 2 },
      }),
    ).toThrow(InvalidShiftSplitError);
  });

  it('DL1-SS-05 accepts manual unequal spans within bounds', () => {
    const shifts = split({
      kind: 'manual',
      spans: [
        {
          startTime: parseInstant({ value: '2026-08-02T09:00:00.000Z' }),
          endTime: parseInstant({ value: '2026-08-02T09:30:00.000Z' }),
          label: 'Setup',
        },
        {
          startTime: parseInstant({ value: '2026-08-02T09:30:00.000Z' }),
          endTime: parseInstant({ value: '2026-08-02T12:00:00.000Z' }),
          label: 'Service',
        },
      ],
    });

    expect(shifts).toHaveLength(2);
    expect(shifts[0]?.label).toBe('Setup');
    expect(shifts[1]?.label).toBe('Service');
  });

  it('DL1-SS-06 rejects the whole split when any manual span is out of bounds', () => {
    expect(() =>
      split({
        kind: 'manual',
        spans: [
          {
            startTime: parseInstant({ value: '2026-08-02T09:00:00.000Z' }),
            endTime: parseInstant({ value: '2026-08-02T10:00:00.000Z' }),
          },
          {
            startTime: parseInstant({ value: '2026-08-02T11:00:00.000Z' }),
            endTime: parseInstant({ value: '2026-08-02T12:30:00.000Z' }),
          },
        ],
      }),
    ).toThrow(ShiftOutOfBoundsError);
  });

  it('DL1-SS-07 allows manual gaps but rejects overlapping spans (CL-014)', () => {
    const gapped = split({
      kind: 'manual',
      spans: [
        {
          startTime: parseInstant({ value: '2026-08-02T09:00:00.000Z' }),
          endTime: parseInstant({ value: '2026-08-02T10:00:00.000Z' }),
        },
        {
          startTime: parseInstant({ value: '2026-08-02T11:00:00.000Z' }),
          endTime: parseInstant({ value: '2026-08-02T12:00:00.000Z' }),
        },
      ],
    });

    expect(gapped).toHaveLength(2);

    expect(() =>
      split({
        kind: 'manual',
        spans: [
          {
            startTime: parseInstant({ value: '2026-08-02T09:00:00.000Z' }),
            endTime: parseInstant({ value: '2026-08-02T10:30:00.000Z' }),
          },
          {
            startTime: parseInstant({ value: '2026-08-02T10:00:00.000Z' }),
            endTime: parseInstant({ value: '2026-08-02T12:00:00.000Z' }),
          },
        ],
      }),
    ).toThrow(InvalidShiftSplitError);
  });

  it('rejects an empty manual span list', () => {
    expect(() => split({ kind: 'manual', spans: [] })).toThrow(
      InvalidShiftSplitError,
    );
  });
});

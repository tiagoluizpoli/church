import { parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { ShiftId } from '@/modules/scheduling/domain/branded-ids/shift-id';
import { findWrapUpWindows } from '@/modules/scheduling/domain/services/scheduling/wrap-up-windows';
import type { WrapUpShift } from '@/modules/scheduling/domain/services/scheduling/wrap-up-windows.types';
import { testShift } from '@/tests/test-support/scheduling-entities';

const at = (time: string) =>
  parseInstant({ value: `2026-10-04T${time}:00.000Z` });

const RECEPCAO = MinistryId.from('6a1d2c3b-4e5f-4a6b-8c7d-9e0f1a2b3c4d');
const LOUVOR = MinistryId.from('7b2e3d4c-5f6a-4b7c-9d8e-0f1a2b3c4d5e');
const MIDIA = MinistryId.from('8c3f4e5d-6a7b-4c8d-ae9f-1a2b3c4d5e6f');

interface PlacedInput {
  id: string;
  ministryId: MinistryId;
  ministryName: string;
  start: string;
  end: string;
  wrapUpMinutes?: number;
  lastInBlock?: boolean;
}

function placed({
  id,
  ministryId,
  ministryName,
  start,
  end,
  wrapUpMinutes = 0,
  lastInBlock = true,
}: PlacedInput): WrapUpShift {
  return {
    shift: testShift({
      id: id as ShiftId,
      startTime: at(start),
      endTime: at(end),
    }),
    ministryId,
    ministryName,
    wrapUpMinutes,
    lastInBlock,
  };
}

const target = placed({
  id: 'target',
  ministryId: RECEPCAO,
  ministryName: 'Recepção',
  start: '10:00',
  end: '11:00',
});

describe('findWrapUpWindows', () => {
  it('names each window once, earliest end first, then by Ministry name', () => {
    const windows = findWrapUpWindows({
      target,
      bookings: [
        placed({
          id: 'louvor-a',
          ministryId: LOUVOR,
          ministryName: 'Louvor',
          start: '08:00',
          end: '09:30',
          wrapUpMinutes: 60,
        }),
        placed({
          id: 'louvor-b',
          ministryId: LOUVOR,
          ministryName: 'Louvor',
          start: '09:00',
          end: '09:30',
          wrapUpMinutes: 60,
        }),
        placed({
          id: 'midia',
          ministryId: MIDIA,
          ministryName: 'Mídia',
          start: '09:00',
          end: '09:45',
          wrapUpMinutes: 45,
        }),
      ],
    });

    expect(windows).toEqual([
      { ministryName: 'Louvor', until: at('10:30') },
      { ministryName: 'Mídia', until: at('10:30') },
    ]);
  });

  it('has no window for a Shift that is not its Ministry’s last in the block, nor at Wrap-up 0', () => {
    const windows = findWrapUpWindows({
      target: { ...target, wrapUpMinutes: 30, lastInBlock: false },
      bookings: [
        placed({
          id: 'early',
          ministryId: LOUVOR,
          ministryName: 'Louvor',
          start: '09:00',
          end: '10:00',
          wrapUpMinutes: 30,
          lastInBlock: false,
        }),
        placed({
          id: 'none',
          ministryId: MIDIA,
          ministryName: 'Mídia',
          start: '11:00',
          end: '12:00',
        }),
      ],
    });

    expect(windows).toEqual([]);
  });

  it('the target’s own window holds a later Assignment of another Ministry, never one of its own', () => {
    const later = (ministryId: MinistryId) =>
      placed({
        id: `later-${ministryId}`,
        ministryId,
        ministryName: 'Other',
        start: '11:00',
        end: '12:00',
      });
    const last = { ...target, wrapUpMinutes: 15 };

    expect(
      findWrapUpWindows({ target: last, bookings: [later(LOUVOR)] }),
    ).toEqual([{ ministryName: 'Recepção', until: at('11:15') }]);
    expect(
      findWrapUpWindows({ target: last, bookings: [later(RECEPCAO)] }),
    ).toEqual([]);
  });
});

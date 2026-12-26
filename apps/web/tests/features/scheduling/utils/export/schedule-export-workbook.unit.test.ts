import { describe, expect, it } from 'vitest';
import { scheduleExportSheets } from '@/features/scheduling/utils/export/schedule-export-workbook';
import type { GetScheduleExportData200 } from '@/infrastructure/api/churchAPI.schemas';

const SHIFT = {
  label: null,
  day: null,
  startTime: '09:00',
  endTime: '12:00',
  sectors: [
    {
      name: 'Berçário',
      paletteIndex: 0,
      people: [{ name: 'Ana Souza', role: 'Professor' }],
    },
  ],
};

/** October with a cancelled Sunday and a Wednesday whose Louvor block is cancelled. */
const DATA: GetScheduleExportData200 = {
  ministry: { name: 'Kids' },
  cycle: {
    name: 'Outubro 2026',
    startDate: '2026-10-01',
    endDate: '2026-10-31',
  },
  range: { from: '2026-10-01', to: '2026-10-31' },
  isDraft: false,
  hasUnsentChanges: false,
  singleSector: null,
  singleRole: null,
  duplicateNames: [],
  parts: [
    {
      kind: 'all',
      name: null,
      week: null,
      path: [],
      singleSector: null,
      singleRole: null,
      services: [],
      groups: [
        {
          kind: 'list',
          name: null,
          events: [
            {
              startDay: '2026-10-04',
              endDay: '2026-10-04',
              title: 'Culto da Família',
              cancelled: false,
              timeBlocks: [{ label: null, cancelled: false, shifts: [SHIFT] }],
            },
            {
              startDay: '2026-10-11',
              endDay: '2026-10-11',
              title: 'Culto da Família',
              cancelled: true,
              timeBlocks: [],
            },
            {
              startDay: '2026-10-14',
              endDay: '2026-10-14',
              title: 'Culto de Quarta',
              cancelled: false,
              timeBlocks: [{ label: 'Louvor', cancelled: true, shifts: [] }],
            },
          ],
        },
      ],
    },
  ],
};

describe('scheduleExportSheets', () => {
  it('writes Cancelado for a cancelled Event and a cancelled block alike', () => {
    const { sheets } = scheduleExportSheets({ data: DATA, locale: 'pt-BR' });

    expect(
      sheets[0]?.rows
        .filter((row) => row.tone === 'cancelled')
        .map((row) => [row.day, row.event, row.volunteer]),
    ).toEqual([
      ['2026-10-11', 'Culto da Família', 'Cancelado'],
      ['2026-10-14', 'Culto de Quarta · Louvor', 'Cancelado'],
    ]);
  });
});

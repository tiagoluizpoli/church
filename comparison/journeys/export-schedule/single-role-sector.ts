import { fillSchedule } from '../_lib/schedules';
import { choose, chooseLayout, openBoard, openExport } from './_export';
import { act, defineJourney } from '@/journey';

const SCHEDULE = { ministry: 'Intercessão', cycle: 'Fevereiro 2027' };

/**
 * Leaf `export-schedule.single-role-sector`: Intercessão has one Role and
 * one Sector; each layout and Excel show how they treat it.
 */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act('fill Intercessão · Fevereiro 2027', async (context) => {
      await fillSchedule(context, { ...SCHEDULE, onePerPlace: true });
      await openBoard(context, SCHEDULE);
    }),
    act('press Exportar', ({ page }) => openExport(page)),
    act('choose Cartões para celular', ({ page }) =>
      chooseLayout(page, 'Cartões para celular'),
    ),
    act('choose Datas em linhas', ({ page }) =>
      chooseLayout(page, 'Datas em linhas'),
    ),
    act('choose Excel', ({ page }) => choose(page, 'Arquivo', /^Excel/)),
  ],
});

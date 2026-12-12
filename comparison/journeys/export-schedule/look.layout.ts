import { chooseLayout, openBoard, openExport } from './_export';
import { act, defineJourney } from '@/journey';

/** Leaf `export-schedule.look.layout`: the preview follows each other Layout. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('open the Kids · Janeiro 2027 board', (context) => openBoard(context)),
    act('press Exportar', ({ page }) => openExport(page)),
    act('choose Datas em linhas', ({ page }) =>
      chooseLayout(page, 'Datas em linhas'),
    ),
    act('choose Mural de cartões', ({ page }) =>
      chooseLayout(page, 'Mural de cartões'),
    ),
    act('choose Cartões para celular', ({ page }) =>
      chooseLayout(page, 'Cartões para celular'),
    ),
  ],
});

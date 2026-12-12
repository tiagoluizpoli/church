import { editorShown, openDecember, openServed, saveBlock } from './_editor';
import { act, defineJourney } from '@/journey';

/** Leaf `prepare-schedule.edit.save-next`: saved, and the next block opens. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openDecember(),
    act('open the first served block', ({ page }) => openServed(page)),
    act('need eight Auxiliares in Kids', ({ page }) =>
      page
        .getByRole('spinbutton', { name: 'Auxiliar em Kids, Horário inteiro' })
        .fill('8'),
    ),
    act('press Salvar e próximo', async ({ page }) => {
      await saveBlock(page, 'Salvar e próximo');
      await editorShown(page);
    }),
  ],
});

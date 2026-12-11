import { toastCloses } from '../_people';
import {
  makeKidsBlockNeedReview,
  openBlock,
  openUsualSetup,
  saveButton,
} from '../_usual-setup';
import { act, defineJourney } from '@/journey';

/** Leaf `usual-setup.block-needs-review`: the note, then a fitting split clears the mark. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    act('make a Kids block need review', ({ api }) =>
      makeKidsBlockNeedReview(api),
    ),
    openUsualSetup('Kids'),
    openBlock('Culto 10:30'),
    act('choose Um Turno para todo o Horário', ({ page }) =>
      page.getByRole('radio', { name: 'Um Turno para todo o Horário' }).check(),
    ),
    act('press Salvar', async ({ page }) => {
      await saveButton(page).click();
      await toastCloses(page, 'Configuração padrão salva');
    }),
  ],
});

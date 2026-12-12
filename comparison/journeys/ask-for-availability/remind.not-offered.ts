import { openAnswers, openKids } from './_ask';
import { act, defineJourney } from '@/journey';

/** Leaf `ask-for-availability.remind.not-offered`: everyone asked in Fevereiro 2027 confirmed. */
export default defineJourney({
  persona: 'leader',
  steps: [
    openKids('Fevereiro 2027', 'assign'),
    act('press Ver respostas', ({ page }) => openAnswers(page)),
  ],
});

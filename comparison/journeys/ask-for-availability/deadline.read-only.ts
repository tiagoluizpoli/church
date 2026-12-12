import { openAnswers, openKids } from './_ask';
import { act, defineJourney } from '@/journey';

/** Leaf `ask-for-availability.deadline.read-only`: Janeiro 2027 is published; no "Editar prazo". */
export default defineJourney({
  persona: 'leader',
  steps: [
    openKids('Janeiro 2027', 'assign'),
    act('press Ver respostas', ({ page }) => openAnswers(page)),
  ],
});

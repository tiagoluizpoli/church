import { toastsGone } from '../_planning/helpers';
import { openTemplate, pressSave } from './_open';
import { defineJourney } from '@/journey';

/** Leaf `edit-event-template.saved-unchanged`: save with nothing changed. */
export default defineJourney({
  persona: 'church-owner',
  steps: [...openTemplate('Culto de Quarta'), pressSave('list'), toastsGone()],
});

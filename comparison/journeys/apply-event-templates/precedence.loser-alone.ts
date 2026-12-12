import { toastsGone } from '../_planning/helpers';
import { applyDialog, pressApply, untick } from './_open';
import { defineJourney } from '@/journey';

/** Leaf `apply-event-templates.precedence.loser-alone`: Culto de Domingo without Santa Ceia. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...applyDialog(),
    untick(['Culto de Quarta', 'Oração do Dia 15', 'Santa Ceia (1º Domingo)']),
    pressApply('closed'),
    toastsGone(),
  ],
});

import { applyDialog, untick } from './_open';
import { defineJourney } from '@/journey';

/** Leaf `apply-event-templates.none-ticked`: every template unticked. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...applyDialog(),
    untick([
      'Culto de Domingo',
      'Culto de Quarta',
      'Oração do Dia 15',
      'Santa Ceia (1º Domingo)',
    ]),
  ],
});

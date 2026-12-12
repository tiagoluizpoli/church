import { createTemplate, templateId, toastsGone } from '../_planning/helpers';
import { applyDialog, pressApply, untick } from './_open';
import { defineJourney } from '@/journey';

/** Leaf `apply-event-templates.precedence.both`: "Ensaio" keeps both with the Sunday services. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...applyDialog(async (context) => {
      await createTemplate(context, {
        name: 'Ensaio',
        weekdays: [0],
        blocks: [{ label: 'Ensaio', startTime: '10:00', endTime: '11:00' }],
        precedences: [
          {
            otherTemplateId: await templateId(context, 'Culto de Domingo'),
            answer: 'both',
          },
          {
            otherTemplateId: await templateId(
              context,
              'Santa Ceia (1º Domingo)',
            ),
            answer: 'both',
          },
        ],
      });
    }),
    untick(['Culto de Quarta', 'Oração do Dia 15', 'Santa Ceia (1º Domingo)']),
    pressApply('closed'),
    toastsGone(),
  ],
});

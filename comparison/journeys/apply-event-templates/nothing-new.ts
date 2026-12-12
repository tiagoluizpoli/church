import {
  applyTemplates,
  listTemplates,
  toastsGone,
} from '../_planning/helpers';
import { applyDialog, pressApply } from './_open';
import { defineJourney } from '@/journey';

/** Leaf `apply-event-templates.nothing-new`: everything is already in the Draft. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...applyDialog(async (context, cycleId) => {
      const templates = await listTemplates(context);
      await applyTemplates(
        context,
        cycleId,
        templates.map(({ id }) => id),
      );
    }),
    pressApply('closed'),
    toastsGone(),
  ],
});

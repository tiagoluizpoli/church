import { deleteAllTemplates } from '../_planning/helpers';
import { applyDialog } from './_open';
import { defineJourney } from '@/journey';

/** Leaf `apply-event-templates.no-templates`: the Church has no template. */
export default defineJourney({
  persona: 'church-owner',
  steps: [...applyDialog((context) => deleteAllTemplates(context))],
});

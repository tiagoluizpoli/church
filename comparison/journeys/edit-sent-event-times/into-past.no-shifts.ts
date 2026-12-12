import { sentCycle } from '../_planning/sent';
import { editIntoPast } from './_into-past';
import { openEdit } from './_open';
import { defineJourney } from '@/journey';

const { steps } = sentCycle(undefined, { open: 'current' });

/** Leaf `edit-sent-event-times.into-past.no-shifts`: the running Event (no Shifts) moved to times already over. */
export default defineJourney({
  persona: 'church-owner',
  steps: [...steps, openEdit('Dia de oração'), ...editIntoPast(2)],
});

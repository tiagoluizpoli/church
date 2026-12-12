import { markEndedCycles } from '../_lib/schedules';
import { openList } from './_list';
import { defineJourney } from '@/journey';

/** Leaf `browse-schedules.row.asking`: Kids Fevereiro 2027 reads "Consultando (N/M confirmados)". */
export default defineJourney({
  persona: 'leader',
  steps: [markEndedCycles('leader'), openList()],
});

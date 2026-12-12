import {
  createCycle,
  DRAFT,
  openCycle,
  perSide,
  setup,
} from '../_planning/helpers';
import { defineJourney } from '@/journey';

const cycle = perSide<string>();

/** Leaf `review-cycle.draft.empty`: a Draft with no Events. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    setup('create an empty Draft', cycle, (context) =>
      createCycle(context, DRAFT),
    ),
    openCycle('open the Draft', cycle.get),
  ],
});

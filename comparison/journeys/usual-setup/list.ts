import { makeKidsBlockNeedReview, openUsualSetup } from '../_usual-setup';
import { act, defineJourney } from '@/journey';

/** Leaf `usual-setup.list`: blocks by template, one of them marked Precisa de revisão. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    act('make a Kids block need review', ({ api }) =>
      makeKidsBlockNeedReview(api),
    ),
    openUsualSetup('Kids'),
  ],
});

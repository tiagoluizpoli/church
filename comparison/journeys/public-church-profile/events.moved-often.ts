import { act, defineJourney, navigate } from '@/journey';

/** Leaf `public-church-profile.events.moved-often`: “Ver histórico” strikes the earlier times. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate('/igreja-semente', 'open Igreja Semente’s page'),
    act('press Ver histórico', ({ page }) =>
      page.getByRole('button', { name: 'Ver histórico' }).first().click(),
    ),
  ],
});

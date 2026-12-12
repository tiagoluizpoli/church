import { COLHEITA_ADMIN, shown, signInWithForm } from '../_planning/helpers';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `browse-cycles.default.none`: the admin of a Church with no Cycle opens Cycles. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate('/login', 'open sign-in'),
    act('sign in as the Igreja Colheita admin', ({ page }) =>
      signInWithForm(page, COLHEITA_ADMIN),
    ),
    act('open Cycles', async ({ open, page }) => {
      await open('/app/cycles');
      await shown(page, 'Nenhum ciclo atual ou futuro.');
    }),
  ],
});

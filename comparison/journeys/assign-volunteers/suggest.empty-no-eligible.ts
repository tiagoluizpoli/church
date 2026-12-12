import {
  answerUnavailableForAll,
  askSeedAvailability,
  modal,
  openBoard,
  sendJourneyCycle,
} from '../_schedules';
import { act, defineJourney, signInAs } from '@/journey';

/** Leaf `assign-volunteers.suggest.empty-no-eligible`: the only answer is "unavailable", so nobody can fill a place. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act("send a new Cycle and ask Kids' availability", async (ctx) => {
      await sendJourneyCycle(ctx, { month: 'next-free' });
      await askSeedAvailability(ctx, { cycle: 'journey' });
    }),
    signInAs('volunteer'),
    act('Rafael Moura answers unavailable for every Shift', (ctx) =>
      answerUnavailableForAll(ctx, { name: 'Rafael Moura', cycle: 'journey' }),
    ),
    signInAs('leader'),
    act("open Kids' board", (ctx) => openBoard(ctx, { cycle: 'journey' })),
    act('press Sugerir escalas', async ({ page }) => {
      await page.getByRole('button', { name: 'Sugerir escalas' }).click();
      await modal(page, 'Sugestão de escalas').waitFor();
    }),
  ],
});

import { churchId } from '../_lib/churches';
import { act, defineJourney } from '@/journey';

/** Leaf `switch-church.link.confirm.stay`: "Permanecer em Igreja Semente" on a link of another Church. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act(
      'open a link to Notificações naming Igreja Colheita',
      async (context) => {
        await context.open(
          `/app/notifications?church=${await churchId(context, 'igreja-colheita')}`,
        );
        await context.page
          .getByText('Este link é de outra igreja')
          .first()
          .waitFor();
      },
    ),
    act('press Permanecer em Igreja Semente', async ({ page }) => {
      await page
        .getByRole('button', { name: 'Permanecer em Igreja Semente' })
        .click();
      await page.waitForURL((url) => url.pathname === '/app');
    }),
  ],
});

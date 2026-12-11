import { churchId, waitUntilOpened } from '../_lib/churches';
import { act, defineJourney } from '@/journey';

/** Leaf `switch-church.link.confirm.switch`: "Trocar para Igreja Colheita" opens the linked list there. */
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
    act('press Trocar para Igreja Colheita', async ({ page }) => {
      await page
        .getByRole('button', { name: 'Trocar para Igreja Colheita' })
        .click();
      await page.waitForURL((url) => !url.pathname.includes('switch-church'));
      await waitUntilOpened(page);
    }),
  ],
});

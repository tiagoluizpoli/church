import { act, defineJourney, navigate } from '@/journey';

/** Leaf `home.serving.updates-empty`: with nothing unread the card is one line (Rafael reads all first). */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    navigate('/app/notifications'),
    act('press Marcar todas como lidas', async ({ page }) => {
      await page
        .getByRole('button', { name: 'Marcar todas como lidas' })
        .click();
      await page.getByText('Tudo lido').first().waitFor();
    }),
    navigate('/app', 'open Home'),
  ],
});

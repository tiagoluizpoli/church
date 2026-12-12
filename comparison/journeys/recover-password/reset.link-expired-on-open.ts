import { act, defineJourney, navigate } from '@/journey';

/** Leaf `recover-password.reset.link-expired-on-open`: a link with no or a wrong code. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate('/reset-password', 'open a link with no code'),
    act(
      'open a link with a wrong code and send a password',
      async ({ open, page }) => {
        await open('/reset-password?token=codigo-que-nao-existe');
        await page
          .getByRole('textbox', { name: 'Nova senha' })
          .fill('nova-senha-123');
        await page.getByRole('button', { name: 'Alterar senha' }).click();
        await page.getByText('Este link expirou. Solicite um novo.').waitFor();
      },
    ),
    act('press Solicitar novo link', async ({ page }) => {
      await page.getByRole('link', { name: 'Solicitar novo link' }).click();
      await page.waitForURL((url) => url.pathname === '/forgot-password');
    }),
  ],
});

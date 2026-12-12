import { act, defineJourney, navigate } from '@/journey';

/** Leaf `recover-password.request.invalid-email`: a bad e-mail is refused on the page. */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate('/forgot-password'),
    act('type a bad e-mail and send', async ({ page }) => {
      await page
        .getByRole('textbox', { name: 'E-mail' })
        .fill('nao-e-um-email');
      await page
        .getByRole('button', { name: 'Enviar link de redefinição' })
        .click();
      await page.getByText('Informe um e-mail válido.').waitFor();
    }),
  ],
});

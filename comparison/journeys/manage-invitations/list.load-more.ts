import { awayFromMinuteTurn, invite, openInvitations } from '../_shared/people';
import { act, defineJourney, navigate, wait } from '@/journey';

const email = (n: number) =>
  `convidado${String(n).padStart(2, '0')}@convidados.test`;

/** Leaf `manage-invitations.list.load-more`: 22 waiting invitations, 20 per page. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    openInvitations(),
    wait('the clock is clear of the minute turn', () => awayFromMinuteTurn()),
    // Expiry shows to the minute: one invite through the dialog, the other 17 replay
    // its request at once so every row lands in the same minute on both sides.
    act('invite 18 more people', async ({ page }) => {
      const sent = page.waitForRequest(
        (request) =>
          request.method() === 'POST' &&
          /\/ministries\/[^/]+\/invitations$/.test(
            new URL(request.url()).pathname,
          ),
      );
      await invite(page, {
        email: email(1),
        ministry: 'Recepção',
        roles: ['Recepcionista'],
      });
      const request = await sent;
      const body = request.postDataJSON() as Record<string, unknown>;
      for (let n = 2; n <= 18; n += 1) {
        const status = await page.evaluate(
          async ({ url, body }) =>
            (
              await fetch(url, {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
              })
            ).status,
          { url: request.url(), body: { ...body, email: email(n) } },
        );
        if (status !== 201)
          throw new Error(`invite ${email(n)}: HTTP ${status}`);
      }
      await page
        .locator('[data-sonner-toast]')
        .first()
        .waitFor({ state: 'detached' });
    }),
    navigate('/app/people/invitations', 'open Convites again'),
    act('press Carregar mais', async ({ page }) => {
      await page.getByRole('button', { name: 'Carregar mais' }).click();
      await page
        .getByRole('button', { name: 'Carregar mais' })
        .waitFor({ state: 'detached' });
    }),
  ],
});

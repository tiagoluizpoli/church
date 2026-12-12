import { idOf, type PerSide, signInAsColheitaAdmin } from '../_lib/invitations';
import { acceptOffer, offerColheitaKids } from './_setup';
import { act, defineJourney } from '@/journey';

const invitations: PerSide = {};

/**
 * Leaf `volunteer-transfer.review.load-failed`: Igreja Colheita cancels the
 * offer while the choice is on screen, so the transfer details cannot load.
 */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('Igreja Colheita offers Kids to the Volunteer', (context) =>
      offerColheitaKids(context, 'volunteer', invitations),
    ),
    act('open the invitation and accept it', (context) =>
      acceptOffer(context, invitations),
    ),
    act('Igreja Colheita cancels the offer meanwhile', async (context) => {
      await signInAsColheitaAdmin(context);
      const rows = await context.query(
        `select m.id from ministry m join organization o on o.id = m.church_id
         where o.slug = 'igreja-colheita' and m.name = 'Kids'`,
      );
      await context.api({
        method: 'POST',
        path: `/api/v1/ministries/${rows[0]?.id}/invitations/${idOf(invitations, context.side)}/revoke`,
      });
      await context.signIn('volunteer');
    }),
    act('choose Transferir meu perfil de voluntário', async ({ page }) => {
      await page
        .getByRole('button', { name: 'Transferir meu perfil de voluntário' })
        .click();
      await page
        .getByText('Não foi possível carregar os detalhes da transferência.')
        .waitFor({ timeout: 30_000 });
    }),
    act('press Voltar', async ({ page }) => {
      await page.getByRole('button', { name: 'Voltar' }).click();
      await page
        .getByRole('heading', { name: 'Você é membro de Igreja Colheita' })
        .waitFor();
    }),
  ],
});

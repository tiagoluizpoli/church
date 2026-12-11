import { PASSWORD } from '../_lib/access';
import { ministryId, type PerSide } from '../_lib/invitations';
import {
  acceptOffer,
  acknowledgeAndContinue,
  CONFIRM,
  chooseTransfer,
  fillConfirm,
  offerColheitaKids,
} from './_setup';
import { act, defineJourney } from '@/journey';

const invitations: PerSide = {};

/**
 * Leaf `volunteer-transfer.confirm.moved-last-leader`: Otávio is left the
 * only leader of Kids (Natália is made a Volunteer), then moves to Igreja
 * Colheita. Kids is left with no leader, so Igreja Semente's admins are
 * told (by e-mail, which the journey cannot see); the owner then sees Kids's
 * members with no leader.
 */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('the owner leaves Otávio the only Kids leader', async (context) => {
      await context.signIn('church-owner');
      const rows = await context.query(
        `select m.id as member, mm.id as membership
         from ministry_membership mm
         join volunteer v on v.id = mm.volunteer_id
         join "user" u on u.id = v.user_id
         join member m on m.user_id = u.id and m.organization_id = mm.church_id
         join ministry mi on mi.id = mm.ministry_id
         where u.email = 'natalia.viana@igreja-semente.test' and mi.name = 'Kids'
           and mm.status = 'active'`,
      );
      const natalia = rows[0];
      if (!natalia) throw new Error('no Kids membership for Natália');
      await context.api({
        method: 'PATCH',
        path: `/api/v1/people/${natalia.member}/ministry-memberships/${natalia.membership}/access`,
        body: { accessLevel: 'volunteer' },
      });
    }),
    act('Igreja Colheita offers Kids to Otávio', (context) =>
      offerColheitaKids(context, 'leader', invitations),
    ),
    act('open the invitation and accept it', (context) =>
      acceptOffer(context, invitations),
    ),
    act('choose Transferir meu perfil de voluntário', chooseTransfer),
    act('acknowledge and press Continuar', acknowledgeAndContinue),
    act('confirm the transfer', async (context) => {
      await fillConfirm(context, {
        password: PASSWORD,
        churchName: 'Igreja Colheita',
      });
      await context.page.getByRole('button', { name: CONFIRM }).click();
      await context.page.waitForURL((url) => url.pathname === '/app');
    }),
    act("the owner opens Kids's members", async (context) => {
      await context.signIn('church-owner');
      const kids = await ministryId(context, 'Kids');
      await context.open(`/app/ministries/${kids}/members`);
    }),
  ],
});

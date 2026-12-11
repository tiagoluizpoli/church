import { churchId } from '../_lib/churches';
import { act, defineJourney } from '@/journey';

/** Leaf `switch-church.link.not-member`: a link naming a Church you do not belong to. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act(
      'open a link to Notificações naming Igreja Colheita',
      async (context) => {
        await context.open(
          `/app/notifications?church=${await churchId(context, 'igreja-colheita')}`,
        );
        await context.page
          .getByText('Este link não está disponível para sua conta.')
          .waitFor();
      },
    ),
  ],
});

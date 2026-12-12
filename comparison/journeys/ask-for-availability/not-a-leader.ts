import { schedulePath, toastGone } from '../_lib/schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `ask-for-availability.not-a-leader`: no way to ask; Montar escala sends to the no-access page. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('open Kids Fevereiro 2027', async (context) => {
      await context.open(
        await schedulePath(context, {
          ministry: 'Kids',
          cycle: 'Fevereiro 2027',
        }),
      );
      await context.page
        .getByText('Você não tem acesso a esta página.')
        .waitFor();
      await toastGone(context.page, 'Você não tem permissão para fazer isso.');
    }),
    act('open its Montar escala', async (context) => {
      await context.open(
        await schedulePath(context, {
          ministry: 'Kids',
          cycle: 'Fevereiro 2027',
          screen: 'assign',
        }),
      );
      await context.page
        .getByText('Só líderes podem abrir esta página')
        .waitFor();
    }),
  ],
});

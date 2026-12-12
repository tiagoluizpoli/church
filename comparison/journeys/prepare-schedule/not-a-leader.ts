import { toastGone } from '../_lib/schedules';
import { openByAddress } from './_editor';
import { act, defineJourney, wait } from '@/journey';

/** Leaf `prepare-schedule.not-a-leader`: a Volunteer gets "Você não tem acesso a esta página.". */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    act('open Kids Fevereiro 2027', async (context) => {
      await openByAddress(context, 'Kids', 'Fevereiro 2027');
      await context.page
        .getByText('Você não tem acesso a esta página.')
        .waitFor();
    }),
    wait('the toast closes', ({ page }) =>
      toastGone(page, 'Você não tem permissão para fazer isso.'),
    ),
  ],
});

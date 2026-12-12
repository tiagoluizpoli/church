import { cycleId, ministryId } from '../_lib/schedules';
import { act, defineJourney } from '@/journey';

/** Leaf `browse-schedules.picker.choose`: the notice's picker lists the Ministries; one opens. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act('open the picker for Kids and Projeção', async (context) => {
      const ids = [
        await ministryId(context, 'Kids'),
        await ministryId(context, 'Projeção'),
      ];
      await context.open(
        `/app/schedules?cycleId=${await cycleId(context, 'Fevereiro 2027')}&ministryIds=${ids.join(',')}`,
      );
      await context.page
        .getByText('Escolha um ministério para preparar')
        .waitFor();
      await context.page.getByText('Projeção').first().waitFor();
    }),
    act('choose Kids', async ({ page }) => {
      await page.getByRole('link', { name: /Kids/ }).first().click();
      await page.getByRole('heading', { level: 1, name: /Kids/ }).waitFor();
    }),
  ],
});

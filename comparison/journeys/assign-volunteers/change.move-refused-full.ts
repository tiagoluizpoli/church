import { openBoard, place } from '../_schedules';
import { act, defineJourney } from '@/journey';

const FULL = ['Ana Ferreira', 'Arthur Guimarães', 'Bianca Cardoso'];

/** Leaf `assign-volunteers.change.move-refused-full`: dragging a chip onto a full sibling Sector is refused. */
export default defineJourney({
  persona: 'leader',
  steps: [
    act('fill Maternal Auxiliar, place Alice Viana in Kids', async (ctx) => {
      for (const name of FULL) {
        await place(ctx, {
          cycle: 'asking',
          role: 'Auxiliar',
          sector: 'Maternal',
          name,
        });
      }
      await place(ctx, {
        cycle: 'asking',
        role: 'Auxiliar',
        sector: 'Kids',
        name: 'Alice Viana',
      });
      await openBoard(ctx, { cycle: 'asking' });
    }),
    act(
      "drag Alice Viana's chip onto the full Maternal Auxiliar",
      async ({ page }) => {
        const chip = page
          .getByRole('button', { name: 'Alice Viana', exact: true })
          .first();
        const target = page
          .getByRole('group', { name: 'Maternal' })
          .first()
          .getByRole('button', { name: 'Ana Ferreira', exact: true });
        const from = await chip.boundingBox();
        const to = await target.boundingBox();
        if (!from || !to) throw new Error('chip or target not on screen');
        await page.mouse.move(
          from.x + from.width / 2,
          from.y + from.height / 2,
        );
        await page.mouse.down();
        for (let step = 1; step <= 10; step += 1) {
          await page.mouse.move(
            from.x + ((to.x - from.x) * step) / 10 + from.width / 2,
            from.y + ((to.y - from.y) * step) / 10 + from.height / 2,
          );
        }
        await page.mouse.up();
        await page.getByText('Não salvo').first().waitFor();
      },
    ),
  ],
});

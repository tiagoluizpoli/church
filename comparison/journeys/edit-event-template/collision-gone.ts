import {
  chooseMenuItem,
  templateDialog,
  toastsGone,
} from '../_planning/helpers';
import { openTemplate, pressSave } from './_open';
import { act, defineJourney } from '@/journey';

/** Leaf `edit-event-template.collision-gone`: Culto de Domingo moved to Saturday loses its Precedence. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    ...openTemplate('Culto de Domingo'),
    act('move it to Saturday', async ({ page }) => {
      await templateDialog(page)
        .getByTestId('template-weekday-toggle-6')
        .click();
      await templateDialog(page)
        .getByTestId('template-weekday-toggle-0')
        .click();
    }),
    act('debug the save button', async ({ page }) => {
      const button = templateDialog(page).getByRole('button', {
        name: 'Salvar alterações',
      });
      const count = await button.count();
      const box = await button.first().boundingBox();
      const info = await page.evaluate(
        ({ x, y }) => {
          const el = document.elementFromPoint(x, y);
          return `${el?.outerHTML.slice(0, 300)} disabled=${(el as HTMLButtonElement)?.disabled}`;
        },
        { x: (box?.x ?? 0) + 5, y: (box?.y ?? 0) + 5 },
      );
      const enabled = await button.first().isEnabled();
      throw new Error(
        `DEBUG count=${count} enabled=${enabled} box=${JSON.stringify(box)} top=${info}`.replaceAll(
          '\n',
          ' ',
        ),
      );
    }),
    pressSave('list'),
    toastsGone(),
    act('open its Prioridades', async ({ page }) => {
      await chooseMenuItem(page, 'Culto de Domingo', 'Prioridades');
      await page.getByTestId('template-precedences-dialog').waitFor();
      await page
        .getByTestId('template-precedences-empty')
        .or(page.getByTestId('template-precedence-row').first())
        .waitFor();
    }),
  ],
});

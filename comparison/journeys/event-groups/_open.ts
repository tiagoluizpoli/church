import { listedMinistryId } from '../_people';
import { perSide, setup } from '../_planning/helpers';
import type { StepContext } from '@/journey';
import { act } from '@/journey';

export const kids = perSide<string>();

/**
 * Finds Kids (after `before`), opens its page and then its "Grupos de
 * eventos" tab, so the browser can go back from the tab.
 */
export function openEventGroups(
  before?: (context: StepContext, kidsId: string) => Promise<void>,
) {
  return [
    setup('find Kids', kids, async (context) => {
      const id = await listedMinistryId(context.api, 'Kids');
      await before?.(context, id);
      return id;
    }),
    act('open Kids', async ({ open, page, side }) => {
      await open(`/app/ministries/${kids.get(side)}`);
      await page
        .getByRole('link', { name: 'Grupos de eventos' })
        .first()
        .waitFor();
    }),
    act('open the Grupos de eventos tab', async ({ page }) => {
      await page
        .getByRole('link', { name: 'Grupos de eventos' })
        .first()
        .click();
      await page.waitForURL((url) => url.pathname.endsWith('/event-groups'));
      await page.getByRole('radio', { name: 'Uma lista só' }).waitFor();
    }),
  ];
}

export function chooseMode(mode: 'Uma lista só' | 'Separar em grupos') {
  return act(`choose ${mode}`, ({ page }) =>
    page.getByRole('radio', { name: mode }).click(),
  );
}

export function pressSave(then: 'saved' | 'confirm' | 'error') {
  return act('press Salvar grupos', async ({ page }) => {
    await page.getByRole('button', { name: 'Salvar grupos' }).click();
    if (then === 'saved')
      await page.getByText('Grupos salvos.').first().waitFor();
    if (then === 'confirm') await page.getByRole('alertdialog').waitFor();
    if (then === 'error') {
      await page
        .getByText(
          /Dê um nome a cada grupo\.|Não foi possível salvar os grupos/,
        )
        .first()
        .waitFor();
    }
  });
}

/** Adds a template to a group through its "Adicionar modelo de evento" choice. */
export function addTemplate(group: string, option: string | RegExp) {
  return act(`add ${String(option)} to ${group}`, async ({ page }) => {
    await page
      .getByRole('group', { name: group })
      .getByRole('combobox', { name: 'Adicionar modelo de evento' })
      .click();
    await page.getByRole('option', { name: option }).click();
  });
}

export function goBack() {
  return act('go back', async ({ page }) => {
    await page.goBack();
    await page.getByRole('alertdialog').waitFor();
  });
}

export const GROUPS = [
  {
    name: 'Domingo',
    templates: ['Culto de Domingo', 'Santa Ceia (1º Domingo)'],
  },
  { name: 'Semana', templates: ['Culto de Quarta'] },
];

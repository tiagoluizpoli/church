import {
  addEvent,
  at,
  CURRENT,
  createCycle,
  DRAFT,
  day,
  openCycle,
  perSide,
  sendCycle,
  setup,
} from '../_planning/helpers';
import { act } from '@/journey';

/**
 * A Draft ("Planejamento") or a Sent Cycle ("Ciclo atual", with one Event so
 * it could be sent), opened, with "Adicionar evento" chosen.
 */
export function newEventOn(state: 'draft' | 'sent') {
  const cycle = perSide<string>();
  return [
    setup(
      `create a ${state === 'draft' ? 'Draft' : 'Sent'} Cycle`,
      cycle,
      async (context) => {
        if (state === 'draft') return createCycle(context, DRAFT);
        const id = await createCycle(context, CURRENT);
        await addEvent(context, id, {
          title: 'Conferência',
          start: at(day(2), '19:00'),
          end: at(day(2), '22:00'),
        });
        await sendCycle(context, id);
        return id;
      },
    ),
    openCycle('open the Cycle', cycle.get),
    act('press Adicionar evento', async ({ page }) => {
      await page
        .getByRole('link', { name: 'Adicionar evento' })
        .first()
        .click();
      await page.waitForURL((url) => url.pathname.endsWith('/events/new'));
      await page.getByTestId('event-editor-form').waitFor();
    }),
  ];
}

export async function saveEvent({
  page,
}: {
  page: import('@playwright/test').Page;
}) {
  await page.getByRole('button', { name: 'Salvar evento' }).click();
  await page.waitForURL((url) => url.search.includes('eventId='));
  await page.getByTestId('selected-cycle-name').waitFor();
}

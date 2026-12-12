import {
  addEvent,
  ahead,
  at,
  CURRENT,
  createCycle,
  DRAFT,
  day,
  FUTURE,
  openCycle,
  perSide,
  sendCycle,
  setup,
  TODAY,
} from '../_planning/helpers';
import { act } from '@/journey';

/**
 * A Draft ("Planejamento"), a Sent Cycle months ahead ("Ciclo enviado") or
 * the Sent Cycle running now ("Ciclo atual"), each Sent one holding one Event
 * so it could be sent, opened, with "Adicionar evento" chosen.
 */
export function newEventOn(state: 'draft' | 'sent' | 'current') {
  const cycle = perSide<string>();
  return [
    setup(`create a ${state} Cycle`, cycle, async (context) => {
      if (state === 'draft') return createCycle(context, DRAFT);
      const id = await createCycle(
        context,
        state === 'sent' ? FUTURE : CURRENT,
      );
      // The running Cycle may end today, so its Event starts at midnight.
      const [start, end] =
        state === 'sent'
          ? [at(ahead(2), '19:00'), at(ahead(2), '22:00')]
          : [at(TODAY, '00:00'), at(day(1), '01:00')];
      await addEvent(context, id, { title: 'Conferência', start, end });
      await sendCycle(context, id);
      return id;
    }),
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

import { sentCycle } from '../_planning/sent';
import { act } from '@/journey';

/** The shared Sent Cycle, then one of its Event pages by address. */
export function openSentEvent(event: 'conferencia' | 'oracao') {
  const { fixture, steps } = sentCycle();
  return [
    ...steps,
    act(`open the ${event} Event page`, async ({ open, page, side }) => {
      const sent = fixture.get(side);
      const cycleId = event === 'oracao' ? sent.currentId : sent.cycleId;
      await open(`/app/cycles/${cycleId}/events/${sent[event].eventId}`);
      await page.getByTestId('event-details-form').waitFor();
    }),
  ];
}

export async function saveDetails({
  page,
}: {
  page: import('@playwright/test').Page;
}) {
  await page.getByRole('button', { name: 'Salvar detalhes' }).click();
  await page.waitForURL((url) => !url.pathname.includes('/events/'));
  await page.getByTestId('selected-cycle-name').waitFor();
}

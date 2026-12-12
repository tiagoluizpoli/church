import {
  draftWithEvents,
  openCycle,
  perSide,
  setup,
} from '../_planning/helpers';
import { act } from '@/journey';

/** A Draft with Events, opened, with "Ver" chosen on one Event. */
export function openDraftEvent(title: 'Retiro de jovens' | 'Vigília') {
  const cycle = perSide<string>();
  return [
    setup(
      'create a Draft with Events',
      cycle,
      async (context) => (await draftWithEvents(context)).cycleId,
    ),
    openCycle('open the Draft', cycle.get),
    act(`press Ver on ${title}`, async ({ page }) => {
      await page
        .getByRole('link', { name: `Ver ${title}` })
        .first()
        .click();
      await page.waitForURL((url) => /\/events\/[^/]+$/.test(url.pathname));
      await page.getByTestId('event-editor-form').waitFor();
    }),
  ];
}

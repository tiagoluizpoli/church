import { expect, test } from '@playwright/test';
import { loadAssignBoardJourney } from '@/tests/fixtures/journeys/assign-board';
import {
  assignBuilderPath,
  signInPersonaPage,
} from '@/tests/fixtures/journeys/assign-church';

/**
 * #1487 P18 — on desktop the volunteer rail stays beside the board while the
 * page scrolls, its list fills the card to its bottom, and the list's
 * scrollbar keeps a gutter instead of covering the cards. Layout needs a real
 * browser: jsdom has no boxes.
 */
test('the desktop volunteer rail sticks, fills its card and keeps the scrollbar off the cards', async ({
  page,
}, testInfo) => {
  const journey = loadAssignBoardJourney({ testInfo });
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInPersonaPage({ page, persona: journey.personas.leader });
  await page.goto(
    assignBuilderPath({
      ministryId: journey.ministries.worship.id,
      cycleId: journey.cycle.id,
    }),
  );
  const rail = page.getByTestId('volunteer-pool');
  const card = rail.getByTestId('volunteer-card').first();
  await expect(card).toBeVisible({ timeout: 15_000 });
  // A Cycle with many Events: the board runs well past the viewport, which is
  // when the rail has room to stay pinned beside it.
  await page.getByTestId('cycle-board-drag-surface').evaluate((element) => {
    element.style.minHeight = '2400px';
  });

  // The app scrolls inside its shell's <main>, under the top bar.
  const scroller = page.locator('main');
  // Mid-board: at the very end the rail rides up with the board's own bottom.
  await scroller.evaluate((element) => {
    element.scrollTop = 1000;
  });
  await expect
    .poll(() => scroller.evaluate((element) => element.scrollTop))
    .toBe(1000);

  const mainBox = await scroller.boundingBox();
  const railBox = await rail.boundingBox();
  const listBox = await rail.locator('.builder-rail-list').boundingBox();
  const scrollbarBox = await rail
    .locator('[data-slot="scroll-area-scrollbar"]')
    .boundingBox();
  const cardBox = await card.boundingBox();
  if (!mainBox || !railBox || !listBox || !scrollbarBox || !cardBox) {
    throw new Error('the rail, its list, scrollbar or first card has no box');
  }
  // Still in view after scrolling: pinned under the top of the scroller.
  expect(railBox.y).toBeGreaterThanOrEqual(mainBox.y);
  expect(railBox.y).toBeLessThanOrEqual(mainBox.y + 24);
  expect(railBox.y + railBox.height).toBeLessThanOrEqual(
    mainBox.y + mainBox.height,
  );
  // The list reaches the card's bottom, less the card's own padding.
  expect(
    railBox.y + railBox.height - (listBox.y + listBox.height),
  ).toBeLessThanOrEqual(17);
  // A gutter between the cards and the scrollbar.
  expect(scrollbarBox.x).toBeGreaterThanOrEqual(cardBox.x + cardBox.width + 4);
});

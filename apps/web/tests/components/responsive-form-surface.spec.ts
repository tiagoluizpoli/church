import { m } from '@church/i18n/messages';
import { expect, test } from '@playwright/test';
import { signInPersonaPage } from '@/tests/fixtures/journeys/assign-church';
import { loadMinistryWorkspaceIndexJourney } from '@/tests/fixtures/journeys/ministry-workspace-index';

// #1914 — a phone drawer's long title stays clear of the close button.
const PT = { locale: 'pt-BR' } as const;
const LONG_NAME =
  'Louvor, Música e Adoração das Celebrações de Domingo à Noite';

test('a long drawer title does not run under the close button at 360px', async ({
  page,
}, testInfo) => {
  const journey = loadMinistryWorkspaceIndexJourney({ testInfo });
  const { worship } = journey.ministries;
  await page.setViewportSize({ width: 360, height: 740 });
  await signInPersonaPage({ page, persona: journey.personas.admin });
  // The name is lengthened in the answers only: the recipe stays as it is.
  await page.route(/\/api\/v1\//, async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replaceAll(
      JSON.stringify(worship.name),
      JSON.stringify(LONG_NAME),
    );
    await route.fulfill({ response, body });
  });
  await page.goto(`/app/ministries/${worship.id}/members`);
  await page
    .getByRole('button', { name: m.ministry_add_member_open({}, PT) })
    .click();

  const dialog = page.getByRole('dialog');
  const title = dialog.getByRole('heading', {
    name: m.ministry_add_member_title({ ministry: LONG_NAME }, PT),
  });
  await expect(title).toBeVisible();
  const close = dialog.getByRole('button', { name: m.shell_close({}, PT) });
  const closeBox = await close.boundingBox();
  // The drawn lines of text, not the heading's box, which is padded.
  const lines = await title.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return Array.from(range.getClientRects(), (rect) => ({
      left: rect.left,
      right: rect.right,
      top: rect.top,
      bottom: rect.bottom,
    }));
  });
  if (!closeBox) throw new Error('The close button has no box');
  expect(lines.length).toBeGreaterThan(0);
  const overlapping = lines.filter(
    (line) =>
      line.right > closeBox.x &&
      line.left < closeBox.x + closeBox.width &&
      line.bottom > closeBox.y &&
      line.top < closeBox.y + closeBox.height,
  );
  expect(overlapping).toEqual([]);
});

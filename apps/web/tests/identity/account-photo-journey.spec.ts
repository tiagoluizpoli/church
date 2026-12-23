import { m } from '@church/i18n/messages';
import { expect, type Page, test } from '@playwright/test';
import { signInPersonaPage } from '@/tests/fixtures/journeys/assign-church';
import { signIn } from '@/tests/fixtures/journeys/identity-actions';
import { loadMinistryWorkspaceIndexJourney } from '@/tests/fixtures/journeys/ministry-workspace-index';

const PT = { locale: 'pt-BR' } as const;
const DESKTOP = { width: 1440, height: 900 };
/** The server's stored side: the crop sends at most 256 px. */
const STORED_SIDE = 256;

interface PageInput {
  page: Page;
}

interface MenuInput extends PageInput {
  name: string;
}

/** A 400×400 PNG drawn by the browser, so the spec needs no binary fixture. */
async function photoPng({ page }: PageInput): Promise<Buffer> {
  const base64 = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(400, 400);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no 2d context');
    context.fillStyle = '#0f766e';
    context.fillRect(0, 0, 400, 400);
    context.fillStyle = '#ffffff';
    context.fillRect(150, 150, 100, 100);
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return btoa(String.fromCharCode(...bytes));
  });
  return Buffer.from(base64, 'base64');
}

function menuTrigger({ page, name }: MenuInput) {
  return page
    .getByRole('button', { name: m.user_menu_account_label({ name }, PT) })
    .filter({ visible: true });
}

// #1803 — a person sets their Account photo on "Minha conta" and sees it in
// the user menu; a file the browser can't open names the types that work;
// on a shared device the next person to sign in sees their own initials,
// never the previous person's photo. The journey owns its Church and people.
test.describe('#1803 — the Account photo on Minha conta and in the user menu', () => {
  test('an unreadable file, a photo added, then another person signs in on the same browser', async ({
    page,
  }, testInfo) => {
    const journey = loadMinistryWorkspaceIndexJourney({ testInfo });
    const { admin, ministryLeader } = journey.personas;
    await page.setViewportSize(DESKTOP);
    await signInPersonaPage({ page, persona: admin });
    await page.goto('/app/account');
    const fileInput = page.getByLabel(m.account_photo_file({}, PT));

    // Named and typed as a PNG, but not a picture: only decoding finds out.
    await fileInput.setInputFiles({
      name: 'photo.png',
      mimeType: 'image/png',
      buffer: Buffer.from('not a picture'),
    });
    await expect(page.getByRole('alert')).toHaveText(
      m.account_photo_unreadable({}, PT),
    );
    await expect(
      page.getByRole('dialog', { name: m.account_photo_crop_title({}, PT) }),
    ).toBeHidden();

    await fileInput.setInputFiles({
      name: 'photo.png',
      mimeType: 'image/png',
      buffer: await photoPng({ page }),
    });
    await page
      .getByRole('button', { name: m.account_photo_crop_confirm({}, PT) })
      .click();
    await expect(page.getByText(m.account_photo_updated({}, PT))).toBeVisible();
    const adminPhoto = menuTrigger({ page, name: admin.name }).locator('img');
    await expect(adminPhoto).toHaveAttribute('src', /\/users\/[^/]+\/photo\//);
    await expect
      .poll(() =>
        adminPhoto.evaluate((image: HTMLImageElement) => image.naturalWidth),
      )
      .toBe(STORED_SIDE);
    const adminPhotoUrl = await adminPhoto.getAttribute('src');

    await menuTrigger({ page, name: admin.name }).click();
    await page
      .getByRole('menuitem', { name: m.user_menu_sign_out({}, PT) })
      .click();
    // The app's own move ("Sair" lands on /, which sends a signed-out person
    // to /login), in this tab: a reload would empty the cache and the shared
    // device would never be tested.
    await expect(page).toHaveURL(/\/login/);
    await signIn({ page, persona: ministryLeader });
    await expect(page).toHaveURL(/\/app/);

    const leaderMenu = menuTrigger({ page, name: ministryLeader.name });
    await expect(leaderMenu).toBeVisible();
    await expect(leaderMenu.locator('img')).toHaveCount(0);
    await expect(page.locator(`img[src="${adminPhotoUrl}"]`)).toHaveCount(0);
  });
});

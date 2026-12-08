import { expect, type Locator } from '@playwright/test';

interface ExpectLandscapeDialogInput {
  /** The open dialog, on a desktop viewport. */
  dialog: Locator;
}

/** Desktop dialogs are landscape (DESIGN.md, Sheets & Overlays): never taller than wide. */
export async function expectLandscapeDialog({
  dialog,
}: ExpectLandscapeDialogInput): Promise<void> {
  await expect
    .poll(async () => {
      const box = await dialog.boundingBox();
      return box ? box.width - box.height : 0;
    })
    .toBeGreaterThan(0);
}

interface ExpectOnlyBodyScrollsInput {
  /** The open dialog, whose body is longer than the space it gets. */
  dialog: Locator;
}

/** Header and footer stay put: only the dialog's body scrolls, never the dialog itself. */
export async function expectOnlyBodyScrolls({
  dialog,
}: ExpectOnlyBodyScrollsInput): Promise<void> {
  await expect
    .poll(() =>
      dialog.evaluate((element) => element.scrollHeight - element.clientHeight),
    )
    .toBe(0);
}

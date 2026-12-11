import type { Page } from '@playwright/test';
import { act, navigate, type Step, wait } from '@/journey';

/** Shared steps for the Identidade da igreja journeys (church-* inventory files). */

export const IDENTITY = '/app/church-identity';

export const openIdentity = () =>
  navigate(IDENTITY, 'open Identidade da igreja');

/** Waits for a toast to show, then for it to close (it closes on a timer). */
export async function toastCame(page: Page, text: string) {
  await page.getByText(text).first().waitFor();
  await page.getByText(text).first().waitFor({ state: 'detached' });
}

/** “Salvar alterações”, then “Configurações salvas” until it closes. */
export const saveChanges = (name = 'save the changes'): Step =>
  act(name, async ({ page }) => {
    await page.getByRole('button', { name: 'Salvar alterações' }).click();
    await toastCame(page, 'Configurações salvas');
  });

/** “Salvar alterações” on a save the form or the server refuses. */
export const saveRefused = (name = 'save the changes'): Step =>
  act(name, async ({ page }) => {
    await page.getByRole('button', { name: 'Salvar alterações' }).click();
    await page.getByText('Nada foi salvo', { exact: false }).first().waitFor();
  });

/** The Church's public page, as a visitor sees it. */
export const openPublicPage = (slug = 'igreja-semente') =>
  navigate(`/${slug}`, 'open the public page');

export const reload = (name = 'reload the page'): Step =>
  act(name, async ({ page }) => {
    await page.reload({ waitUntil: 'load' });
  });

export const field = (page: Page, name: string) =>
  page.getByRole('textbox', { name, exact: true });

/** Fills a field and leaves it (blur runs the field's checks). */
export const fillField = (name: string, value: string, label?: string): Step =>
  act(
    label ??
      `type ${value.length > 30 ? 'a long value' : `“${value}”`} in ${name}`,
    async ({ page }) => {
      await field(page, name).fill(value);
      await field(page, name).blur();
    },
  );

/** A PNG (or WebP/JPEG) the browser draws, so no binary fixture is needed. */
export async function drawnImage(
  page: Page,
  input: {
    width: number;
    height: number;
    transparent?: boolean;
    type?: string;
  },
): Promise<Buffer> {
  const base64 = await page.evaluate(
    async ({ width, height, transparent, type }) => {
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no 2d context');
      if (!transparent) {
        context.fillStyle = '#0f766e';
        context.fillRect(0, 0, width, height);
      }
      context.fillStyle = '#1e3a8a';
      context.fillRect(width / 4, height / 4, width / 2, height / 2);
      const blob = await canvas.convertToBlob({ type: type ?? 'image/png' });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = '';
      for (const byte of bytes) binary += String.fromCharCode(byte);
      return btoa(binary);
    },
    input,
  );
  return Buffer.from(base64, 'base64');
}

/** Picks a logo file in the card's hidden file input. */
export const pickLogo = (
  name: string,
  file: (
    page: Page,
  ) => Promise<{ name: string; mimeType: string; buffer: Buffer }>,
  until?: (page: Page) => Promise<unknown>,
): Step =>
  act(name, async ({ page }) => {
    await page.getByLabel('Arquivo do logo').setInputFiles(await file(page));
    if (until) await until(page);
  });

export const cropDialog = (page: Page) =>
  page.getByRole('dialog', { name: 'Enquadrar o logo' });

/** Uploads a 400×300 logo through the framing dialog and waits for “Logo atualizado”. */
export const uploadLogo = (name = 'upload a new logo'): Step =>
  act(name, async ({ page }) => {
    await page.getByLabel('Arquivo do logo').setInputFiles({
      name: 'logo.png',
      mimeType: 'image/png',
      buffer: await drawnImage(page, { width: 400, height: 300 }),
    });
    await page.getByRole('button', { name: 'Usar recorte' }).click();
    await toastCame(page, 'Logo atualizado');
  });

export const waitFor = (name: string, text: string | RegExp): Step =>
  wait(name, ({ page }) => page.getByText(text).first().waitFor());

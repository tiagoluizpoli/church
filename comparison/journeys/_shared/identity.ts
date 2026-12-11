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

/** Contact row `n` (1-based) of “Contatos”. */
export const contactRow = (page: Page, n: number) =>
  page.getByRole('listitem').filter({
    has: page.getByRole('button', { name: `Remover contato ${n}` }),
  });

/** Social Link row `n` (1-based) of “Redes sociais”. */
export const socialRow = (page: Page, n: number) =>
  page.getByRole('listitem').filter({
    has: page.getByRole('textbox', { name: `Link ${n}`, exact: true }),
  });

/** “+ Contato”: a new private Celular row at the end. */
export const addContact = (page: Page) =>
  page.getByRole('button', { name: '+ Contato' }).click();

/** “+ Rede social” → a network (or “Colar um link…”). */
export async function addSocial(page: Page, network: string) {
  await page.getByRole('button', { name: 'Rede social' }).click();
  await page.getByRole('menuitem', { name: network }).click();
}

/** Picks an option in a select-like combobox. */
export async function choose(
  page: Page,
  combobox: ReturnType<Page['getByRole']>,
  option: string,
) {
  await combobox.click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

export const addressDialog = (page: Page) =>
  page.getByRole('dialog', { name: /^(Novo endereço|Editar endereço)$/ });

/** “Adicionar endereço” → “Adicionar endereço manualmente”. */
export async function openManualAddress(page: Page) {
  await page
    .getByRole('button', { name: 'Adicionar endereço', exact: true })
    .click();
  await addressDialog(page)
    .getByRole('button', { name: 'Adicionar endereço manualmente' })
    .click();
}

/** Fills the manual fields of the address dialog. */
export async function fillAddress(
  page: Page,
  address: {
    street: string;
    number: string;
    bairro: string;
    city: string;
    label?: string;
  },
) {
  const dialog = addressDialog(page);
  await dialog.getByRole('textbox', { name: 'Rua' }).fill(address.street);
  await dialog.getByRole('textbox', { name: 'Número' }).fill(address.number);
  await dialog.getByRole('textbox', { name: 'Bairro' }).fill(address.bairro);
  await dialog.getByRole('textbox', { name: 'Cidade' }).fill(address.city);
  await choose(page, dialog.getByRole('combobox', { name: 'UF' }), 'SP');
  if (address.label)
    await dialog
      .getByRole('textbox', { name: 'Nome do local' })
      .fill(address.label);
  // Google's map may take the focus while it fails to load: end on no focused field.
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
}

/** Presses the dialog's confirm button (“Adicionar” or “Aplicar”) and waits for it to close. */
export async function confirmAddress(
  page: Page,
  button: 'Adicionar' | 'Aplicar',
) {
  await addressDialog(page)
    .getByRole('button', { name: button, exact: true })
    .click();
  await addressDialog(page).waitFor({ state: 'detached' });
}

export const RUA_DAS_FLORES = {
  street: 'Rua das Flores',
  number: '120',
  bairro: 'Taquaral',
  city: 'Campinas',
  label: 'Congregação Taquaral',
};

/** “Excluir {name}” on an address row. */
export const deleteAddress = (page: Page, name: string) =>
  page.getByRole('button', { name: `Excluir ${name}`, exact: true }).click();

export const inUseDialog = (page: Page, name: string) =>
  page.getByRole('dialog', { name: `Excluir ${name}?` });

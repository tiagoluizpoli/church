import type { Page } from '@playwright/test';
import {
  openSchedule,
  restoreRandomUuid,
  schedulePath,
  sendCurrentCycle,
  toastGone,
} from '../_lib/schedules';
import { act, type Step, type StepContext } from '@/journey';

/** The owner sends this month's Cycle; then `persona` opens Kids's Schedule of it. */
export function openDecember(persona = 'leader', ministry = 'Kids'): Step[] {
  return [
    act('send a Cycle for this month', async (context) => {
      await sendCurrentCycle(context);
      await context.signIn(persona);
    }),
    act(`open ${ministry} Dezembro 2026`, async (context) => {
      await restoreRandomUuid(context.page);
      await openSchedule(context, { ministry, cycle: 'Dezembro 2026' });
    }),
  ];
}

/** Opens a Schedule's Horários as the journey's persona. */
export function openHorarios(ministry: string, cycle: string): Step {
  return act(`open ${ministry} ${cycle}`, async (context) => {
    await restoreRandomUuid(context.page);
    await openSchedule(context, { ministry, cycle });
  });
}

/** Opens a Schedule by its address (for pages that never show its title). */
export async function openByAddress(
  context: StepContext,
  ministry: string,
  cycle: string,
) {
  await context.open(await schedulePath(context, { ministry, cycle }));
}

/** Waits for the editor of a time block to show. */
export async function editorShown(page: Page) {
  await page.getByRole('button', { name: 'Fechar horário' }).waitFor();
  await page.getByText('Carregando horário…').waitFor({ state: 'detached' });
}

/** Opens the time block of the `nth` row with this text (0 is the first). */
export async function openRow(page: Page, text: string | RegExp, nth = 0) {
  await page
    .getByRole('row')
    .filter({ hasText: text })
    .nth(nth)
    .getByRole('link')
    .click();
  await editorShown(page);
}

/** Opens the first time block the Ministry does not serve. */
export const openNotServed = (page: Page) => openRow(page, 'Não atende');

/** Opens the first served time block ("… turno · N pessoas"). */
export const openServed = (page: Page) => openRow(page, /turnos? · /);

/** Types a number into every people-needed cell of the editor. */
export async function fillHeadcounts(page: Page, value: string) {
  const cells = page
    .getByRole('region', { name: 'Pessoas necessárias' })
    .getByRole('spinbutton');
  for (const cell of await cells.all()) await cell.fill(value);
}

/** Presses a save button and waits for the saved toast to come and go. */
export async function saveBlock(page: Page, button = 'Salvar') {
  await page.getByRole('button', { name: button, exact: true }).click();
  // A toast's timer stops while the pointer rests on it.
  await page.mouse.move(0, 0);
  await page.getByText('Preparação do horário salva.').first().waitFor();
  await toastGone(page, 'Preparação do horário salva.');
}

/** Types a time into one of a manual Shift's time fields ("Fim do Turno 1"). */
export async function setTime(
  page: Page,
  field: string,
  hour: string,
  minute: string,
) {
  const group = page.getByRole('group', { name: field, exact: true });
  await group.getByRole('spinbutton', { name: /^hora/ }).click();
  await page.keyboard.type(hour);
  await group.getByRole('spinbutton', { name: /^minuto/ }).click();
  await page.keyboard.type(minute);
}

/** Ticks "Serve neste horário". */
export async function tickServes(page: Page) {
  await page.getByRole('checkbox', { name: 'Serve neste horário' }).click();
  await page.getByRole('group', { name: 'Divisão em Turnos' }).waitFor();
}

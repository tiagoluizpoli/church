import type { Page } from '@playwright/test';
import { act, type Step, type StepContext } from '@/journey';

/**
 * Shared steps for the People and Ministries journeys (#1564, batch J3).
 * Names and ids come from the `development` seed; see inventory/personas.yaml.
 */

/** SEED_PERSONA_PASSWORD of the development seed, for sign-ins through the form. */
export const SEED_PASSWORD = 'dev-password-123';

/** Signs in through the login form the app sent a signed-out visitor to. */
export function signInThroughForm(email: string): Step {
  return act(`sign in as ${email}`, async ({ page }) => {
    await page.getByRole('textbox', { name: 'E-mail' }).fill(email);
    await page.getByRole('textbox', { name: 'Senha' }).fill(SEED_PASSWORD);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await page
      .getByRole('button', { name: 'Entrar' })
      .waitFor({ state: 'detached' });
  });
}

/** Waits until the People list shows its rows (or its empty or error state). */
export async function peopleListed(page: Page) {
  await page
    .getByRole('grid', { name: 'Pessoas' })
    .or(page.getByText('Nenhum membro corresponde a estes filtros.'))
    .or(page.getByText('Não foi possível carregar as pessoas.'))
    .first()
    .waitFor();
}

/** Types into Pessoas' search and waits for the address to keep it. */
export async function searchPeople(page: Page, text: string) {
  await page.getByRole('searchbox', { name: 'Nome ou e-mail' }).fill(text);
  await page.keyboard.press('Enter');
  await page.waitForURL((url) => url.searchParams.get('search') === text);
  await peopleListed(page);
}

/** Picks an option of one of Pessoas' (or a Ministry's) filter comboboxes. */
export async function pickFilter(page: Page, filter: string, option: string) {
  await page.getByRole('combobox', { name: filter }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

/** Opens a person's page from Pessoas, found by their name. */
export function openPerson(name: string, stepName = `open ${name}`): Step {
  return act(stepName, async ({ open, page }) => {
    await open(`/app/people?search=${encodeURIComponent(name)}`);
    await page.getByRole('link', { name: `Ver ${name}`, exact: true }).click();
    await page.getByRole('heading', { level: 1, name }).waitFor();
  });
}

const TAB_PATHS = new Map([
  ['Estrutura', '/operational'],
  ['Membros', '/members'],
  ['Configuração padrão', '/usual-setup'],
  ['Grupos de eventos', '/event-groups'],
  ['Configurações', '/settings'],
]);

/** Opens a Ministry from the Ministries page, on one of its tabs. */
export function openMinistry(
  name: string,
  tab?: string,
  stepName = `open ${name}${tab ? ` on ${tab}` : ''}`,
): Step {
  return act(stepName, async ({ open, page }) => {
    await open(`/app/ministries?search=${encodeURIComponent(name)}`);
    await page.getByRole('link', { name: `Ver ${name}`, exact: true }).click();
    await page.getByRole('heading', { level: 1, name }).waitFor();
    if (tab) {
      await page
        .getByRole('navigation', { name: 'Seções do ministério' })
        .getByRole('link', { name: tab, exact: true })
        .click();
      await page.waitForURL((url) =>
        url.pathname.endsWith(TAB_PATHS.get(tab) ?? ''),
      );
    }
  });
}

/** Seed ids, for links opened without the list (signed out, or out of a leader's reach). */
export const SEED_MEMBER = {
  beatriz: '7de035c0-dcdb-885f-8a17-7aeb9ea73a35',
  aliceMartins: '5873b316-4b2f-8083-838b-4ad7394589d9',
} as const;

export const SEED_MINISTRY = {
  kids: '45af790a-c58f-8a1b-b038-260b63660889',
  intercessao: 'b8d0add3-7f85-844e-82f4-628ccc55ab73',
} as const;

/** A well-formed id that names nothing. */
export const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

/** Waits for a toast with this text, then for it to close (it closes on a timer). */
export async function toastCloses(page: Page, text: string | RegExp) {
  const toast = page.locator('[data-sonner-toast]').filter({ hasText: text });
  await toast.first().waitFor();
  // An add's toast lasts its undo window (10 s); the default is shorter.
  await toast.first().waitFor({ state: 'detached', timeout: 30_000 });
}

/** Opens a person's ⋯ menu on their row of one Ministry. */
export async function openRowMenu(page: Page, ministry: string) {
  await page
    .getByRole('button', { name: new RegExp(`^Ações de .+ em ${ministry}$`) })
    .click();
}

/** Opens a person's ⋯ menu on one Ministry row and picks an item. */
export async function rowAction(page: Page, ministry: string, item: string) {
  await openRowMenu(page, ministry);
  await page.getByRole('menuitem', { name: item }).click();
}

type Api = StepContext['api'];

async function json<T>(response: Awaited<ReturnType<Api>>): Promise<T> {
  if (!response.ok()) {
    throw new Error(
      `${response.url()}: ${response.status()} ${await response.text()}`,
    );
  }
  return (await response.json()) as T;
}

/** A Ministry's id by its name, as the persona sees the Ministries. */
export async function ministryId(api: Api, name: string): Promise<string> {
  const { ministries } = await json<{
    ministries: { id: string; name: string }[];
  }>(await api('/api/v1/ministries'));
  const found = ministries.find((ministry) => ministry.name === name);
  if (!found) throw new Error(`no Ministry named ${name}`);
  return found.id;
}

/** Creates a Ministry (a Church admin's call) and answers its id. */
export async function createMinistry(api: Api, name: string): Promise<string> {
  const { id } = await json<{ id: string }>(
    await api('/api/v1/ministries', { method: 'POST', data: { name } }),
  );
  return id;
}

/** The ids of a Ministry's active Roles, by name. */
export async function roleIds(
  api: Api,
  ministry: string,
  names: string[],
): Promise<string[]> {
  const id = await ministryId(api, ministry);
  const { roles } = await json<{ roles: { id: string; name: string }[] }>(
    await api(`/api/v1/ministries/${id}/roles`),
  );
  return names.map((name) => {
    const role = roles.find((candidate) => candidate.name === name);
    if (!role) throw new Error(`no Role ${name} in ${ministry}`);
    return role.id;
  });
}

/** Adds a Church Member to a Ministry over the API (setup the seed lacks). */
export async function addMember(
  api: Api,
  input: {
    memberId: string;
    ministry: string;
    level: 'volunteer' | 'leader';
    roles?: string[];
  },
) {
  const id = await ministryId(api, input.ministry);
  await json(
    await api(`/api/v1/ministries/${id}/members`, {
      method: 'POST',
      data: {
        memberId: input.memberId,
        ministryAccessLevel: input.level,
        roleIds: await roleIds(api, input.ministry, input.roles ?? []),
      },
    }),
  );
}

/** The Church Membership id of the person whose page is open. */
export function shownMemberId(page: Page): string {
  const id = /\/app\/people\/([0-9a-f-]{36})/.exec(page.url())?.[1];
  if (!id) throw new Error(`not on a person's page: ${page.url()}`);
  return id;
}

/** Creates a Sector in a Ministry over the API (setup the seed lacks). */
export async function createSector(api: Api, ministry: string, name: string) {
  const id = await ministryId(api, ministry);
  await json(
    await api(`/api/v1/ministries/${id}/sectors`, {
      method: 'POST',
      data: { name },
    }),
  );
}

/** Opens the ⋯ menu of a Sector or Role row on Estrutura and picks an item. */
export async function catalogAction(page: Page, row: string, item: string) {
  await page
    .getByRole('button', { name: `Ações de ${row}`, exact: true })
    .click();
  await page.getByRole('menuitem', { name: item }).click();
}

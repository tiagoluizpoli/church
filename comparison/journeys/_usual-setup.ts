import type { Page } from '@playwright/test';
import { listedMinistryId, openMinistry } from './_people';
import { act, type Step, type StepContext } from '@/journey';

/** Usual setup (Configuração padrão) helpers. */

type Api = StepContext['api'];

async function call<T>(
  api: Api,
  path: string,
  init?: Parameters<Api>[1],
): Promise<T> {
  const response = await api(path, init);
  if (!response.ok()) {
    throw new Error(`${path}: ${response.status()} ${await response.text()}`);
  }
  const text = await response.text();
  return (text ? JSON.parse(text) : {}) as T;
}

interface UsualSetupBlock {
  templateId: string;
  templateName: string;
  sourceTemplateTimeBlockId: string;
  label: string;
  entry?: { headcounts: { shiftIndex: number }[] };
}

interface TemplateBlock {
  id: string;
  label: string;
  startTime: string;
  endTime: string;
  isPublic: boolean;
  place: unknown;
  placeAddressId: string | null;
}

/**
 * Setup: Kids' "Culto de Domingo · Culto 10:30" (10:30–12:30) is split into
 * two manual Shifts, then the template block is cut to end at 12:00, so the
 * saved Shifts no longer fit and the block needs review.
 */
export async function makeKidsBlockNeedReview(api: Api) {
  const kids = await listedMinistryId(api, 'Kids');
  const { blocks } = await call<{ blocks: UsualSetupBlock[] }>(
    api,
    `/api/v1/ministries/${kids}/usual-setup`,
  );
  const block = blocks.find(
    (candidate) =>
      candidate.templateName === 'Culto de Domingo' &&
      candidate.label === 'Culto 10:30',
  );
  if (!block?.entry) throw new Error('no served Culto 10:30 block in Kids');
  const headcounts = [0, 1].flatMap(
    (shiftIndex) =>
      block.entry?.headcounts.map((headcount) => ({
        ...headcount,
        shiftIndex,
      })) ?? [],
  );
  await call(
    api,
    `/api/v1/ministries/${kids}/usual-setup/${block.sourceTemplateTimeBlockId}`,
    {
      method: 'PUT',
      data: {
        serves: true,
        shiftSplit: {
          kind: 'manual',
          spans: [
            { startTime: '10:30', endTime: '11:30' },
            { startTime: '11:30', endTime: '12:30' },
          ],
        },
        headcounts,
      },
    },
  );
  const template = await call<{
    id: string;
    name: string;
    recurrence: unknown;
    blocks: TemplateBlock[];
  }>(api, `/api/v1/admin/event-templates/${block.templateId}`);
  await call(api, `/api/v1/admin/event-templates/${template.id}`, {
    method: 'PATCH',
    data: {
      name: template.name,
      recurrence: template.recurrence,
      blocks: template.blocks.map((templateBlock) => ({
        id: templateBlock.id,
        label: templateBlock.label,
        startTime: templateBlock.startTime,
        endTime:
          templateBlock.id === block.sourceTemplateTimeBlockId
            ? '12:00'
            : templateBlock.endTime,
        isPublic: templateBlock.isPublic,
        ...(templateBlock.placeAddressId
          ? { placeAddressId: templateBlock.placeAddressId }
          : templateBlock.place
            ? { place: templateBlock.place }
            : {}),
      })),
    },
  });
}

/** Opens a Ministry's Configuração padrão tab. */
export function openUsualSetup(ministry: string): Step {
  return openMinistry(ministry, 'Configuração padrão');
}

/** Opens one Time block of the Configuração padrão list by its label. */
export function openBlock(label: string): Step {
  return act(`open ${label}`, async ({ page }) => {
    await page
      .getByRole('link', { name: `Ver ${label}` })
      .first()
      .click();
    await page.getByRole('checkbox', { name: 'Serve neste horário' }).waitFor();
  });
}

export function saveButton(page: Page) {
  return page
    .getByRole('main')
    .getByRole('button', { name: 'Salvar', exact: true });
}

export function count(page: Page, cell: string) {
  return page.getByRole('spinbutton', { name: cell });
}

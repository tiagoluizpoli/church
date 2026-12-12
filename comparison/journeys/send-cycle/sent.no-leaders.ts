import {
  addEvent,
  ahead,
  api,
  at,
  COLHEITA_ADMIN,
  createCycle,
  DRAFT,
  openCycle,
  perSide,
  setup,
  signInWithForm,
  toastsGone,
} from '../_planning/helpers';
import { act, defineJourney, navigate } from '@/journey';

const cycle = perSide<string>();

/**
 * Leaf `send-cycle.sent.no-leaders`: the Igreja Colheita admin archives its
 * only Ministry (so no Ministry has a leader) and sends a Draft.
 */
export default defineJourney({
  persona: 'signed-out',
  steps: [
    navigate('/login', 'open sign-in'),
    act('sign in as the Igreja Colheita admin', ({ page }) =>
      signInWithForm(page, COLHEITA_ADMIN),
    ),
    setup(
      'archive the Ministries and create a Draft',
      cycle,
      async (context) => {
        const { ministries } = await api<{ ministries: { id: string }[] }>(
          context,
          'GET',
          '/api/v1/ministries/',
        );
        for (const { id } of ministries) {
          await api(context, 'POST', `/api/v1/ministries/${id}/archive`, {});
        }
        const cycleId = await createCycle(context, DRAFT);
        await addEvent(context, cycleId, {
          title: 'Culto de ação de graças',
          start: at(ahead(2), '19:00'),
          end: at(ahead(2), '21:00'),
        });
        return cycleId;
      },
    ),
    openCycle('open the Draft', cycle.get),
    act('press Enviar aos ministérios', async ({ page }) => {
      await page.getByTestId('send-cycle-button').click();
      await page.getByTestId('cycle-send-summary').waitFor();
    }),
    act('confirm the send', async ({ page }) => {
      await page.getByTestId('confirm-cycle-send-button').click();
      await page.getByRole('dialog').waitFor({ state: 'detached' });
      await page
        .getByText('Enviado')
        .filter({ visible: true })
        .first()
        .waitFor();
    }),
    toastsGone(),
  ],
});

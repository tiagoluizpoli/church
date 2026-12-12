import { nowAsDate } from '@church/time';
import {
  openAddDialog,
  pickMinistry,
  pressAdd,
  tickRole,
} from '../_add-dialog';
import { openPerson, toastCloses } from '../_people';
import { act, defineJourney, navigate, signInAs } from '@/journey';

/** Leaf `add-to-ministry-from-person.undo.not-used`: the window ends and Rafael is told. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    openPerson('Rafael Moura'),
    openAddDialog(),
    pickMinistry('Projeção'),
    tickRole('Operador de Projeção'),
    act('press Adicionar and let the Desfazer window end', async ({ page }) => {
      // The notice shows its minute: start early in one so both sides share it.
      while (nowAsDate().getUTCSeconds() > 30) await page.waitForTimeout(1_000);
      await pressAdd(page);
      await toastCloses(page, /faz parte de/);
    }),
    signInAs('volunteer'),
    navigate('/app/notifications', 'open his notifications'),
    act('wait for the notice about Projeção', async ({ page }) => {
      // The notice is written once the window ends; reload until it arrives (a minute under load).
      // The list renders each notice twice (phone and desktop layouts); one is hidden.
      const notice = page
        .getByText('Você agora faz parte de Projeção')
        .filter({ visible: true })
        .first();
      for (let attempt = 0; attempt < 30; attempt += 1) {
        if (await notice.isVisible()) return;
        await page.waitForTimeout(2_000);
        await page.reload();
      }
      throw new Error('no notice about Projeção');
    }),
  ],
});

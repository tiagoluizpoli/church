import {
  addVolunteerByName,
  askSeedAvailability,
  modal,
  needRole,
  notified,
  openBell,
  place,
  publish,
  raiseSwap,
  sendJourneyCycle,
} from '../_schedules';
import { awayFromMinuteTurn } from '../_shared/people';
import { act, defineJourney, signInAs, wait } from '@/journey';

/** Leaf `resolve-swap-request.alert.no-leader-admins`: Recepção has no leader, so a ChurchAdmin is alerted. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act('publish a Recepção Schedule with Sílvia Tavares', async (ctx) => {
      await needRole(ctx, { ministry: 'Recepção', role: 'Recepcionista' });
      await addVolunteerByName(ctx, {
        ministry: 'Recepção',
        name: 'Sílvia Tavares',
        roles: ['Recepcionista'],
      });
      await sendJourneyCycle(ctx, { month: 'next-free' });
      await askSeedAvailability(ctx, {
        ministry: 'Recepção',
        cycle: 'journey',
      });
      await place(ctx, {
        ministry: 'Recepção',
        cycle: 'journey',
        role: 'Recepcionista',
        sector: 'Geral',
        name: 'Sílvia Tavares',
      });
      await publish(ctx, { ministry: 'Recepção', cycle: 'journey' });
    }),
    signInAs('church-admin'),
    // The alert shows the minute it arrived.
    wait('the clock is clear of the minute turn', () => awayFromMinuteTurn()),
    act('Sílvia Tavares asks for a swap', (ctx) =>
      raiseSwap(ctx, { name: 'Sílvia Tavares', ministry: 'Recepção' }),
    ),
    signInAs('church-owner'),
    act('open Início as Helena Duarte', async (ctx) => {
      await notified(ctx, {
        name: 'Helena Duarte',
        kind: 'swap_request',
        about: 'Sílvia Tavares',
      });
      await ctx.open('/app');
      await ctx.page.getByRole('heading', { level: 1 }).first().waitFor();
    }),
    act('open the bell', ({ page }) => openBell(page)),
    act('open the alert', async ({ page }) => {
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /Sílvia Tavares pediu troca/ })
        .first()
        .click();
      await modal(page, 'Pedido de troca').waitFor({ timeout: 60_000 });
    }),
  ],
});

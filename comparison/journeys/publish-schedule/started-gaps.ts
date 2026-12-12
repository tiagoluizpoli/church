import {
  addMember,
  askAvailability,
  modal,
  needRole,
  openBoard,
  place,
  sentCycle,
  toastCame,
  toastGone,
} from '../_schedules';
import { act, defineJourney, wait } from '@/journey';

/**
 * Leaf `publish-schedule.started-gaps`: this month's Cycle, every place ahead
 * filled but the Wednesdays already past still open.
 */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    act(
      'Recepção serves Wednesdays this month, its ahead places filled',
      async (ctx) => {
        await needRole(ctx, { ministry: 'Recepção', role: 'Recepcionista' });
        await addMember(ctx, {
          ministry: 'Recepção',
          name: 'Sílvia Tavares',
          roles: ['Recepcionista'],
        });
        await sentCycle(ctx, { month: 'current' });
        await askAvailability(ctx, { ministry: 'Recepção', cycle: 'journey' });
        const ahead = await ctx.query(
          `select count(*)::int as n from shift s
         join ministry_participation p on p.id = s.participation_id
         join event e on e.id = p.event_id join ministry m on m.id = p.ministry_id
         where m.name = 'Recepção' and e.cycle_id = (select id from cycle where name = 'Ciclo da jornada')
           and s.start_time > now()`,
        );
        for (let skip = 0; skip < (ahead[0]?.n as number); skip += 1) {
          await place(ctx, {
            ministry: 'Recepção',
            cycle: 'journey',
            role: 'Recepcionista',
            sector: 'Geral',
            name: 'Sílvia Tavares',
            skip,
          });
        }
        await openBoard(ctx, { ministry: 'Recepção', cycle: 'journey' });
      },
    ),
    act('press Publicar escala', async ({ page }) => {
      await page.getByRole('button', { name: 'Publicar escala' }).click();
      await modal(page, 'Publicar esta escala?').waitFor();
    }),
    act('confirm, and the dialog asks again', async ({ page }) => {
      await modal(page, 'Publicar esta escala?')
        .getByRole('button', { name: 'Publicar escala' })
        .click();
      await modal(page, 'Publicar esta escala?')
        .getByText(/vagas? ainda precisa/)
        .waitFor();
    }),
    act('confirm again', async ({ page }) => {
      await modal(page, 'Publicar esta escala?')
        .getByRole('button', { name: 'Publicar escala' })
        .click();
      await toastCame(page, 'Escala publicada');
    }),
    wait('the toast closes', ({ page }) => toastGone(page, 'Escala publicada')),
  ],
});

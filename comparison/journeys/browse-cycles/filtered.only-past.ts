import { api, shown } from '../_planning/helpers';
import { act, defineJourney, navigate } from '@/journey';

/** Leaf `browse-cycles.filtered.only-past`: a name only a closed Cycle has. */
export default defineJourney({
  persona: 'church-owner',
  steps: [
    navigate('/app/cycles'),
    act('search for the closed Cycle', async (context) => {
      const { cycles } = await api<{
        cycles: { name: string; state: string }[];
      }>(context, 'GET', '/api/v1/admin/cycles?state=past');
      const name = cycles[0]?.name;
      if (!name) throw new Error('no closed Cycle in the seed');
      await context.page.getByRole('searchbox', { name: 'Nome' }).fill(name);
      await shown(
        context.page,
        'Só um ciclo encerrado corresponde a estes filtros.',
      );
    }),
  ],
});

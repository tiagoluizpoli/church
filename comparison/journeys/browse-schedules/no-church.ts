import { act, defineJourney, navigate } from '@/journey';

/** Leaf `browse-schedules.no-church`: sent to "Sem acesso à Igreja". */
export default defineJourney({
  persona: 'no-church',
  steps: [
    navigate('/app/schedules'),
    act('land on Sem acesso à Igreja', ({ page }) =>
      page.getByText('Sem acesso à Igreja').first().waitFor(),
    ),
  ],
});

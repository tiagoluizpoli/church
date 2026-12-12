import { act, defineJourney, navigate } from '@/journey';

/** Leaf `browse-people.leader.scope`: a Ministry leader sees only their Ministries' people. */
export default defineJourney({
  persona: 'leader',
  steps: [
    navigate('/app/people'),
    act('open the Ministério filter', ({ page }) =>
      page.getByRole('combobox', { name: 'Ministério' }).click(),
    ),
  ],
});

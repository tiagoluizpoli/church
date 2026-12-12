import { markEndedCycles } from '../_lib/schedules';
import { act, defineJourney, navigate, signInAs } from '@/journey';

/** Leaf `browse-schedules.non-leader.no-menu-entry`: no "Escalas" in a Volunteer's or Member's menu. */
export default defineJourney({
  persona: 'volunteer',
  steps: [
    markEndedCycles('volunteer'),
    navigate('/app', 'open Home as a Volunteer'),
    act('look at the side menu', ({ page }) =>
      page.getByRole('link', { name: 'Disponibilidade' }).first().waitFor(),
    ),
    signInAs('member'),
    navigate('/app', 'open Home as a plain Member'),
    act('look at the Member side menu', ({ page }) =>
      page.getByRole('link', { name: 'Início' }).first().waitFor(),
    ),
  ],
});

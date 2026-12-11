import { memberAction, openMembers } from '../_members';
import { addMember, openPerson, shownMemberId } from '../_people';
import { confirmWithToast } from '../_person-actions';
import { act, defineJourney } from '@/journey';

/** Leaf `change-ministry-member.removed-self`: an admin removes herself from Recepção. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    // Setup: Sílvia serves nowhere; make her a Recepção Volunteer.
    openPerson('Sílvia Tavares', 'open her own page'),
    act('make herself a Recepção Volunteer', ({ api, page }) =>
      addMember(api, {
        memberId: shownMemberId(page),
        ministry: 'Recepção',
        level: 'volunteer',
        roles: ['Recepcionista'],
      }),
    ),
    openMembers('Recepção'),
    memberAction('Sílvia Tavares', 'Remover do ministério'),
    confirmWithToast(
      'Remover',
      'Sílvia Tavares não faz mais parte de Recepção.',
    ),
  ],
});

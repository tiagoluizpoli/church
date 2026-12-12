import { memberAction, openMembers } from '../_members';
import { addMember, openPerson, shownMemberId } from '../_people';
import { confirmWithToast } from '../_person-actions';
import { act, defineJourney } from '@/journey';

/** Leaf `change-ministry-member.make-self-volunteer`: an admin steps down in Kids. */
export default defineJourney({
  persona: 'church-admin',
  steps: [
    // Setup: Sílvia serves nowhere; make her a Kids leader with a Role.
    openPerson('Sílvia Tavares', 'open her own page'),
    act('make herself a Kids leader', ({ api, page }) =>
      addMember(api, {
        memberId: shownMemberId(page),
        ministry: 'Kids',
        level: 'leader',
        roles: ['Auxiliar'],
      }),
    ),
    openMembers('Kids'),
    memberAction('Sílvia Tavares', 'Tornar voluntário'),
    confirmWithToast('Tornar voluntário', 'Você agora é voluntário em Kids.'),
  ],
});

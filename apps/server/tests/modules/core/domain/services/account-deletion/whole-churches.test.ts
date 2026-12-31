import { describe, expect, it } from 'vitest';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { decideWholeChurches } from '@/modules/core/domain/services/account-deletion/whole-churches';

const ALFA = ChurchId.from('00000000-0000-4000-8000-00000000000a');
const BETA = ChurchId.from('00000000-0000-4000-8000-00000000000b');
const GAMA = ChurchId.from('00000000-0000-4000-8000-00000000000c');

const soleMember = (churchId: ChurchId) => ({
  module: 'core',
  reason: 'sole-member-owner',
  churchId,
});

describe('decideWholeChurches (W8)', () => {
  it('deletes the sole-member Churches the operator confirmed, and keeps the others refused', () => {
    expect(
      decideWholeChurches({
        refusals: [soleMember(ALFA), soleMember(BETA)],
        confirmedChurchIds: [ALFA],
      }),
    ).toEqual({ refusals: [soleMember(BETA)], deletedChurchIds: [ALFA] });
  });

  it('refuses a confirmed Church that someone else is now a member of', () => {
    const owner = { module: 'core', reason: 'church-owner', churchId: GAMA };

    expect(
      decideWholeChurches({ refusals: [owner], confirmedChurchIds: [GAMA] }),
    ).toEqual({
      refusals: [
        owner,
        { module: 'core', reason: 'not-sole-member', churchId: GAMA },
      ],
      deletedChurchIds: [],
    });
  });

  it('leaves another Module’s refusal in a Church it deletes standing', () => {
    const scheduling = {
      module: 'scheduling',
      reason: 'sole-member-owner',
      churchId: ALFA,
    };

    expect(
      decideWholeChurches({
        refusals: [soleMember(ALFA), scheduling],
        confirmedChurchIds: [ALFA],
      }),
    ).toEqual({ refusals: [scheduling], deletedChurchIds: [ALFA] });
  });

  it('deletes nothing when nothing is confirmed, as for the person themselves', () => {
    expect(
      decideWholeChurches({
        refusals: [soleMember(ALFA)],
        confirmedChurchIds: [],
      }),
    ).toEqual({ refusals: [soleMember(ALFA)], deletedChurchIds: [] });
  });
});

import type { ChurchId } from '../../branded-ids/church-id';
import type {
  DecideWholeChurchesInput,
  SoleMemberChurchIdsInput,
  WholeChurchesDecision,
} from './whole-churches.types';
import type { AccountDeletionRefusal } from '@/modules/core/domain/contracts/application/account-deletion-share';

/** Core's refusal of an Owner who is the Church's only member. */
export const SOLE_MEMBER_OWNER = 'sole-member-owner';
/** A Church the operator confirmed that is no longer one only this person is in. */
export const NOT_SOLE_MEMBER = 'not-sole-member';
/** Core's Module name, as its share answers. */
const CORE = 'core';

/** Core's refusal of an Owner who is the only member of that Church. */
export function isSoleMemberRefusal(refusal: AccountDeletionRefusal): boolean {
  return refusal.module === CORE && refusal.reason === SOLE_MEMBER_OWNER;
}

/** The Churches whose only member is the person, in the refusals' order. */
export function soleMemberChurchIds({
  refusals,
}: SoleMemberChurchIdsInput): ChurchId[] {
  return refusals
    .filter(isSoleMemberRefusal)
    .flatMap((refusal) => (refusal.churchId ? [refusal.churchId] : []));
}

/**
 * W8 (spec #1545, section 11): the Platform Operator may delete a Church whose
 * only member is the person, whole, and only the ones it confirmed. The rest
 * of the refusals stand. A confirmed Church that isn't such a Church now
 * refuses, so nothing goes that the operator's preview didn't name.
 */
export function decideWholeChurches({
  refusals,
  confirmedChurchIds,
}: DecideWholeChurchesInput): WholeChurchesDecision {
  const soleChurchIds = soleMemberChurchIds({ refusals });
  const deleted = (churchId: ChurchId | null) =>
    churchId !== null &&
    soleChurchIds.includes(churchId) &&
    confirmedChurchIds.includes(churchId);
  const notSoleMember: AccountDeletionRefusal[] = confirmedChurchIds
    .filter((churchId) => !soleChurchIds.includes(churchId))
    .map((churchId) => ({ module: CORE, reason: NOT_SOLE_MEMBER, churchId }));
  return {
    refusals: [
      ...refusals.filter(
        (refusal) =>
          !(isSoleMemberRefusal(refusal) && deleted(refusal.churchId)),
      ),
      ...notSoleMember,
    ],
    deletedChurchIds: soleChurchIds.filter(deleted),
  };
}

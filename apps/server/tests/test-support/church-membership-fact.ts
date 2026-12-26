import type { ChurchMembershipFact } from '@/modules/core/domain/authority/types';

type ChurchMembershipFactInput = Omit<
  ChurchMembershipFact,
  'modulesLocked' | 'modulesLockWaiting'
> &
  Partial<Pick<ChurchMembershipFact, 'modulesLocked' | 'modulesLockWaiting'>>;

/** A caller's Church Membership fact; by default none of its Modules locked. */
export function churchMembershipFact(
  fact: ChurchMembershipFactInput,
): ChurchMembershipFact {
  return { modulesLocked: [], modulesLockWaiting: [], ...fact };
}

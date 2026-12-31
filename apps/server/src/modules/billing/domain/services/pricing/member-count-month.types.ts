import type { Instant } from '@lunalabs/time';
import type { ChurchCountState } from '@/modules/billing/domain/contracts/infrastructure/member-count.repository';

export interface MemberCountMonthOfInput {
  at: Instant;
  timeZone: string;
}

export interface IsMemberCountDueInput
  extends MemberCountMonthOfInput,
    Pick<ChurchCountState, 'lastCount' | 'newestMemberAt'> {}

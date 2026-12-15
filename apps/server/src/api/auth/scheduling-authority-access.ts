/**
 * Scheduling's request guards for its own objects. Each takes the object
 * decision from `ISchedulingAuthority`, then answers it through Core's
 * `assertAllowedDecision`, so the order stays 403 without a
 * Ministry-management function, then 404.
 */
import { requestCaller } from '../utils/request-caller';
import { assertAllowedDecision } from './authority-access';
import type {
  AssertParticipationScopeInput,
  AssertShiftScopeInput,
} from './scheduling-authority-access.types';

/** `assertAllowedDecision` for managing the Shift. */
export async function assertShiftScope({
  schedulingAuthority,
  shiftId,
  ...access
}: AssertShiftScopeInput): Promise<void> {
  const caller = requestCaller(access);
  const decision = await schedulingAuthority.decideManageShift({
    ...caller,
    shiftId,
  });
  await assertAllowedDecision({ ...access, allowed: decision.allowed });
}

/** `assertAllowedDecision` for managing the Ministry Participation. */
export async function assertParticipationScope({
  schedulingAuthority,
  participationId,
  ...access
}: AssertParticipationScopeInput): Promise<void> {
  const caller = requestCaller(access);
  const decision = await schedulingAuthority.decideManageParticipation({
    ...caller,
    participationId,
  });
  await assertAllowedDecision({ ...access, allowed: decision.allowed });
}

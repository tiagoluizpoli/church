import type {
  DecideOwningMinistryInput,
  DecideParticipationPermissionInput,
  DecideShiftPermissionInput,
  ISchedulingAuthority,
  SchedulingAuthorityDependencies,
} from '../domain/contracts/application/scheduling-authority';
import type { SchedulingMinistryRepository } from '../domain/contracts/infrastructure/scheduling-ministry.repository';
import type { SchedulingPermissionQuestion } from '../domain/permissions/scheduling-access';
import type { AuthorityDecision } from '@/modules/core/domain/authority/types';
import type { IAuthorityManager } from '@/modules/core/domain/contracts/application/authority-manager';
import { recordQuestion } from '@/modules/core/domain/permissions/record-question';

export class DbSchedulingAuthority implements ISchedulingAuthority {
  private readonly ministryRepository: SchedulingMinistryRepository;
  private readonly authorityManager: Pick<
    IAuthorityManager<SchedulingPermissionQuestion>,
    'decidePermission'
  >;

  constructor({
    ministryRepository,
    authorityManager,
  }: SchedulingAuthorityDependencies) {
    this.ministryRepository = ministryRepository;
    this.authorityManager = authorityManager;
  }

  async decideParticipationPermission({
    participationId,
    ...caller
  }: DecideParticipationPermissionInput): Promise<AuthorityDecision> {
    const ministryId =
      await this.ministryRepository.resolveParticipationMinistry({
        churchId: caller.churchId,
        participationId,
      });
    return this.decideOwningMinistry({ ...caller, ministryId });
  }

  async decideShiftPermission({
    shiftId,
    ...caller
  }: DecideShiftPermissionInput): Promise<AuthorityDecision> {
    const ministryId = await this.ministryRepository.resolveShiftMinistry({
      churchId: caller.churchId,
      shiftId,
    });
    return this.decideOwningMinistry({ ...caller, ministryId });
  }

  /** No Ministry found is a missing record, refused as a hidden one is. */
  private async decideOwningMinistry({
    ministryId,
    permission,
    ...caller
  }: DecideOwningMinistryInput): Promise<AuthorityDecision> {
    if (!ministryId) return { allowed: false, reason: 'RESOURCE_NOT_FOUND' };
    const { churchId } = caller;
    const question = recordQuestion<SchedulingPermissionQuestion>({
      permission,
      record: { churchId, ministryId },
    });
    return this.authorityManager.decidePermission({
      ...caller,
      question,
      scope: 'object',
    });
  }
}

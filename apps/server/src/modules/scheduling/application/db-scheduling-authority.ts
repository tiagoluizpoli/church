import type {
  DecideManageOwningMinistryInput,
  DecideManageParticipationInput,
  DecideManageShiftInput,
  ISchedulingAuthority,
  SchedulingAuthorityDependencies,
} from '../domain/contracts/application/scheduling-authority';
import type { SchedulingMinistryRepository } from '../domain/contracts/infrastructure/scheduling-ministry.repository';
import type { AuthorityDecision } from '@/modules/core/domain/authority/types';
import type { IAuthorityManager } from '@/modules/core/domain/contracts/application/authority-manager';

export class DbSchedulingAuthority implements ISchedulingAuthority {
  private readonly ministryRepository: SchedulingMinistryRepository;
  private readonly authorityManager: Pick<IAuthorityManager, 'decideAuthority'>;

  constructor({
    ministryRepository,
    authorityManager,
  }: SchedulingAuthorityDependencies) {
    this.ministryRepository = ministryRepository;
    this.authorityManager = authorityManager;
  }

  async decideManageParticipation({
    participationId,
    ...caller
  }: DecideManageParticipationInput): Promise<AuthorityDecision> {
    const ministryId =
      await this.ministryRepository.resolveParticipationMinistry({
        churchId: caller.churchId,
        participationId,
      });
    return this.decideManageOwningMinistry({ ...caller, ministryId });
  }

  async decideManageShift({
    shiftId,
    ...caller
  }: DecideManageShiftInput): Promise<AuthorityDecision> {
    const ministryId = await this.ministryRepository.resolveShiftMinistry({
      churchId: caller.churchId,
      shiftId,
    });
    return this.decideManageOwningMinistry({ ...caller, ministryId });
  }

  /** No Ministry found is a missing target, which Core answers as not found. */
  private decideManageOwningMinistry({
    ministryId,
    ...caller
  }: DecideManageOwningMinistryInput): Promise<AuthorityDecision> {
    return this.authorityManager.decideAuthority({
      ...caller,
      action: 'manage',
      resource: ministryId
        ? { type: 'ministry', churchId: caller.churchId, ministryId }
        : null,
      scope: 'object',
    });
  }
}

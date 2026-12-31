import { toDate } from '@lunalabs/time';
import type {
  AccountDeletionChurchPart,
  AccountDeletionRefusal,
  CoreAccountDeletionShareDependencies,
  DeleteAccountShareInput,
  DescribeAccountDeletionShareInput,
  IAccountDeletionShare,
  RefuseAccountDeletionInput,
} from '../domain/contracts/application/account-deletion-share';
import type { AccountDeletionRepository } from '../domain/contracts/infrastructure/account-deletion.repository';

export const CORE_MODULE = 'core';

/**
 * Core's share of an Account deletion: it refuses an Owner and the Platform
 * Operator's User, tells which Ministries end or lose their last leader, and
 * clears Core's links by its marks. It runs last, after every Module's.
 */
export class CoreAccountDeletionShare implements IAccountDeletionShare {
  readonly module = CORE_MODULE;
  private readonly repository: AccountDeletionRepository;

  constructor({ repository }: CoreAccountDeletionShareDependencies) {
    this.repository = repository;
  }

  /** The Church locks are the deletion's own; Core needs none more. */
  async lock(): Promise<void> {}

  async refuse({
    userId,
    tx,
  }: RefuseAccountDeletionInput): Promise<AccountDeletionRefusal[]> {
    const refusals: AccountDeletionRefusal[] = [];
    if (await this.repository.isPlatformOperator({ userId, tx })) {
      refusals.push({
        module: this.module,
        reason: 'platform-operator',
        churchId: null,
      });
    }
    for (const owned of await this.repository.listOwnedChurches({
      userId,
      tx,
    })) {
      refusals.push({
        module: this.module,
        // The operator command alone deletes a Church its Owner is alone in (W8, ticket 6).
        reason: owned.onlyMember ? 'sole-member-owner' : 'church-owner',
        churchId: owned.churchId,
      });
    }
    return refusals;
  }

  async describe({
    userId,
    churchIds,
  }: DescribeAccountDeletionShareInput): Promise<AccountDeletionChurchPart[]> {
    const parts = await this.repository.listMinistryParts({
      userId,
      churchIds,
    });
    return parts.map((part) => ({ ...part, module: this.module }));
  }

  delete({ userId, at, tx }: DeleteAccountShareInput): Promise<void> {
    return this.repository.eraseCoreShare({
      userId,
      at: toDate({ instant: at }),
      tx,
    });
  }
}

import type {
  AccountDeletionChurchPart,
  AccountDeletionRefusal,
  CoreAccountDeletionShareDependencies,
  DeleteAccountShareInput,
  IAccountDeletionShare,
} from '../domain/contracts/application/account-deletion-share';
import type { AccountDeletionRepository } from '../domain/contracts/infrastructure/account-deletion.repository';

/**
 * The Supporting Modules' share: the queued and stored emails addressed to
 * them go. It runs after every Module's, which can queue one, and before
 * Core's, which erases the address it finds them by.
 */
export class NotificationsAccountDeletionShare
  implements IAccountDeletionShare
{
  readonly module = 'notifications';
  private readonly repository: AccountDeletionRepository;

  constructor({ repository }: CoreAccountDeletionShareDependencies) {
    this.repository = repository;
  }

  async lock(): Promise<void> {}

  async refuse(): Promise<AccountDeletionRefusal[]> {
    return [];
  }

  async describe(): Promise<AccountDeletionChurchPart[]> {
    return [];
  }

  delete({ userId, tx }: DeleteAccountShareInput): Promise<void> {
    return this.repository.eraseSupportingShare({ userId, tx });
  }
}

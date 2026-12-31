import type {
  AccountDeletionEmailFailure,
  AccountDeletionEntry,
  AccountDeletionLog,
  AccountDeletionLogoRemovalFailure,
  AccountDeletionPhotoRemovalFailure,
} from '../../domain/contracts/infrastructure/account-deletion-log';

export class ConsoleAccountDeletionLog implements AccountDeletionLog {
  recordDeletion(entry: AccountDeletionEntry): void {
    console.info('[AccountDeletion] deleted', JSON.stringify(entry));
  }

  recordEmailFailure(entry: AccountDeletionEmailFailure): void {
    console.warn('[AccountDeletion] final email failed', JSON.stringify(entry));
  }

  recordLogoRemovalFailure(entry: AccountDeletionLogoRemovalFailure): void {
    console.warn(
      '[AccountDeletion] logo files left in storage',
      JSON.stringify(entry),
    );
  }

  recordPhotoRemovalFailure(entry: AccountDeletionPhotoRemovalFailure): void {
    console.warn(
      '[AccountDeletion] photo files left in storage',
      JSON.stringify(entry),
    );
  }
}

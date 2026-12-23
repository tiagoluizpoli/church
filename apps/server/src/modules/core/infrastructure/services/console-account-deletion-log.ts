import type {
  AccountDeletionEmailFailure,
  AccountDeletionEntry,
  AccountDeletionLog,
} from '../../domain/contracts/infrastructure/account-deletion-log';

export class ConsoleAccountDeletionLog implements AccountDeletionLog {
  recordDeletion(entry: AccountDeletionEntry): void {
    console.info('[AccountDeletion] deleted', JSON.stringify(entry));
  }

  recordEmailFailure(entry: AccountDeletionEmailFailure): void {
    console.warn('[AccountDeletion] final email failed', JSON.stringify(entry));
  }
}

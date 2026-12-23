import type {
  AccountPhotoLog,
  AccountPhotoRemovalFailure,
} from '../../domain/contracts/infrastructure/account-photo-log';

export class ConsoleAccountPhotoLog implements AccountPhotoLog {
  recordFileRemovalFailure(entry: AccountPhotoRemovalFailure): void {
    console.warn(
      '[AccountPhoto] photo file left in storage',
      JSON.stringify(entry),
    );
  }
}

import { DomainError } from '@lunalabs/building-blocks';

export class AccountPhotoTooLargeError extends DomainError {
  readonly code = 'ACCOUNT_PHOTO_TOO_LARGE' as const;
  constructor() {
    super('The photo file is over 5 MB');
  }
}

export class AccountPhotoTooSmallError extends DomainError {
  readonly code = 'ACCOUNT_PHOTO_TOO_SMALL' as const;
  constructor() {
    super("The photo's longest side is under 128 px");
  }
}

export class AccountPhotoNotSquareError extends DomainError {
  readonly code = 'ACCOUNT_PHOTO_NOT_SQUARE' as const;
  constructor() {
    super('The photo is not square');
  }
}

export class AccountPhotoUnsupportedTypeError extends DomainError {
  readonly code = 'ACCOUNT_PHOTO_UNSUPPORTED_TYPE' as const;
  constructor() {
    super('The photo is not a readable PNG, JPEG or WebP image');
  }
}

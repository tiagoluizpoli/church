import { DomainError } from '@lunalabs/building-blocks';

export class SwapRequestUnpublishedError extends DomainError {
  readonly code = 'SWAP_REQUEST_UNPUBLISHED' as const;
  constructor() {
    super('A swap request needs a published Assignment');
  }
}

export class SwapRequestShiftStartedError extends DomainError {
  readonly code = 'SWAP_REQUEST_SHIFT_STARTED' as const;
  constructor() {
    super('The Shift has started; a swap request can no longer be raised');
  }
}

export class SwapRequestAlreadyOpenError extends DomainError {
  readonly code = 'SWAP_REQUEST_ALREADY_OPEN' as const;
  constructor() {
    super('This Assignment already has an open swap request');
  }
}

/** Undoing a close is refused: the Assignment was moved, removed or asked about again since. */
export class SwapRequestChangedError extends DomainError {
  readonly code = 'SWAP_REQUEST_CHANGED' as const;
  constructor() {
    super('The Assignment changed since the swap request was closed');
  }
}

/** Only the person who closed a swap request may undo it. */
export class SwapRequestUndoForbiddenError extends DomainError {
  readonly code = 'FORBIDDEN' as const;
  constructor() {
    super('Only the person who closed the swap request may undo it');
  }
}

export class SwapRequestNotOpenError extends DomainError {
  readonly code = 'SWAP_REQUEST_NOT_OPEN' as const;
  constructor() {
    super('The swap request is already closed');
  }
}

interface SwapRequestReasonTooShortInput {
  minLength: number;
}

/** The reason is required: missing, blank or under the minimum once trimmed. */
export class SwapRequestReasonTooShortError extends DomainError {
  readonly code = 'SWAP_REQUEST_REASON_TOO_SHORT' as const;
  readonly minLength: number;
  constructor({ minLength }: SwapRequestReasonTooShortInput) {
    super(`The reason needs at least ${minLength} characters`);
    this.minLength = minLength;
  }
}

interface SwapRequestNoteTooLongInput {
  maxLength: number;
}

export class SwapRequestNoteTooLongError extends DomainError {
  readonly code = 'SWAP_REQUEST_NOTE_TOO_LONG' as const;
  readonly maxLength: number;
  constructor({ maxLength }: SwapRequestNoteTooLongInput) {
    super(`The note is longer than ${maxLength} characters`);
    this.maxLength = maxLength;
  }
}

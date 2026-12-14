import { DomainError } from '@lunalabs/building-blocks';
import { describe, expect, it } from 'vitest';
import { EmailSendError } from '@/email-send-error';

describe('EmailSendError', () => {
  it('inherits from DomainError and Error', () => {
    const error = new EmailSendError({
      message: 'send failed',
      retryable: true,
    });
    expect(error).toBeInstanceOf(DomainError);
    expect(error).toBeInstanceOf(Error);
  });

  it('stores retryable and formats the message', () => {
    const error = new EmailSendError({
      message: 'send failed',
      retryable: false,
    });
    expect(error.name).toBe('EmailSendError');
    expect(error.code).toBe('EMAIL_SEND_FAILED');
    expect(error.message).toBe('send failed');
    expect(error.retryable).toBe(false);
  });
});

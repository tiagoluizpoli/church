import { m } from '@church/i18n/messages';
import { AxiosError } from 'axios';
import { describe, expect, it } from 'vitest';
import {
  requestErrorCode,
  requestErrorMessage,
} from '@/shared/utils/request-error-message';

function axiosFailure(data?: unknown) {
  const error = new AxiosError('Request failed with status code 500');
  if (data !== undefined) {
    error.response = { data } as AxiosError['response'];
  }
  return error;
}

describe('requestErrorMessage', () => {
  it('shows the server-translated message from the response envelope', () => {
    expect(
      requestErrorMessage(axiosFailure({ message: 'Não encontrado.' })),
    ).toBe('Não encontrado.');
  });

  it('falls back to the generic error on a network failure', () => {
    expect(requestErrorMessage(axiosFailure())).toBe(m.common_generic_error());
  });

  it('falls back to the generic error for a non-request error', () => {
    expect(requestErrorMessage(new Error('boom'))).toBe(
      m.common_generic_error(),
    );
  });
});

describe('requestErrorCode', () => {
  it("reads the server's envelope code", () => {
    const error = axiosFailure({ error: 'MINISTRY_NOT_FOUND' });
    expect(requestErrorCode({ error })).toBe('MINISTRY_NOT_FOUND');
  });

  it('has none on a network failure, a non-string code or a non-request error', () => {
    expect(requestErrorCode({ error: axiosFailure() })).toBeUndefined();
    expect(
      requestErrorCode({ error: axiosFailure({ error: 7 }) }),
    ).toBeUndefined();
    expect(requestErrorCode({ error: new Error('boom') })).toBeUndefined();
  });
});

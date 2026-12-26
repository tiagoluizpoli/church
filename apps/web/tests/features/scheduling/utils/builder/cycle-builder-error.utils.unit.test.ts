import { AxiosError, type AxiosResponse } from 'axios';
import { describe, expect, it } from 'vitest';
import { builderErrorMessage } from '@/features/scheduling/utils/builder/cycle-builder-error.utils';

interface ApiErrorInput {
  status: number;
  message: string;
}

function apiError({ status, message }: ApiErrorInput): AxiosError {
  return new AxiosError('failed', 'ERR', undefined, undefined, {
    status,
    data: { message },
  } as AxiosResponse);
}

describe('builderErrorMessage (#1608)', () => {
  it("shows the server's refusal for a 4xx", () => {
    expect(
      builderErrorMessage({
        error: apiError({ status: 409, message: 'Setor cheio' }),
        fallback: 'Atribuição falhou',
      }),
    ).toBe('Setor cheio');
  });

  it("keeps the action's own message when the server failed", () => {
    for (const status of [500, 503]) {
      expect(
        builderErrorMessage({
          error: apiError({ status, message: 'Algo deu errado.' }),
          fallback: 'Atribuição falhou',
        }),
      ).toBe('Atribuição falhou');
    }
  });
});

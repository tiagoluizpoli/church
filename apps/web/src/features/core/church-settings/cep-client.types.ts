import type { z } from 'zod';
import type {
  brasilApiResponseSchema,
  viaCepResponseSchema,
} from './cep-client';

/** The fields a CEP fills in the address dialog; the same ones manual entry edits. */
export interface CepAddress {
  cep: string;
  street: string;
  bairro: string;
  city: string;
  uf: string;
  /** Only when the provider knows where the CEP is (BrasilAPI v2 does for many). */
  latitude?: number;
  longitude?: number;
}

export type ViaCepResponse = z.infer<typeof viaCepResponseSchema>;

export type BrasilApiResponse = z.infer<typeof brasilApiResponseSchema>;

export interface ProviderInput {
  cep: string;
  signal?: AbortSignal;
}

export interface GetJsonInput {
  url: string;
  signal?: AbortSignal;
}

export interface FromViaCepInput {
  data: ViaCepResponse;
}

export interface FromBrasilApiInput {
  data: BrasilApiResponse;
}

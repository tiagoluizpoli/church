import type { UpdateChurchSettingsBody } from '@/infrastructure/api/churchAPI.schemas';

export interface FormatCnpjInput {
  digits: string;
}

/** `Rua A, 120 · Centro · Campinas/SP`, one line. */
export interface AddressSummaryInput {
  address: Pick<
    Required<UpdateChurchSettingsBody['addresses'][number]>,
    'street' | 'number' | 'complement' | 'bairro' | 'city' | 'uf'
  >;
}

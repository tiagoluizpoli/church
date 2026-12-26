import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { ChurchAddress } from '@/modules/core/domain/church-address';

export interface FindChurchLegalDetailsInput {
  churchId: ChurchId;
}

/** The Main Address's postal fields, without its label, pin or visibility. */
export type ChurchPostalAddress = Pick<
  ChurchAddress,
  'street' | 'number' | 'complement' | 'bairro' | 'city' | 'uf' | 'cep'
>;

/** What Core keeps about who a Church is legally and where it is. */
export interface ChurchLegalDetails {
  /** From the Church Legal Profile; null without one. */
  legalName: string | null;
  /** 14 characters, letters in capitals, from the Church Legal Profile; null without one. */
  cnpj: string | null;
  /** The Main Address; null while the Church has no address. */
  mainAddress: ChurchPostalAddress | null;
}

/**
 * Core's read contract for another Module (ADR-0022): the Church Legal Profile
 * and Main Address, read without `core:church-settings.view`. The caller asks
 * its own permission first; Billing reads it only to prefill its Billing
 * Profile (spec #1551, section 1).
 */
export interface ChurchLegalDetailsRepository {
  find(input: FindChurchLegalDetailsInput): Promise<ChurchLegalDetails>;
}

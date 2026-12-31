import type { Instant } from '@lunalabs/time';
import type { BillingDocumentType } from './services/profile/billing-document.types';
import type { ChurchPostalAddress } from '@/modules/core/domain/contracts/infrastructure/church-legal-details.repository';

/** The payer's address, part of what identifies who pays the Bills; `cep` is 8 digits. */
export type BillingAddress = Omit<ChurchPostalAddress, 'cep'> & { cep: string };

/** Who pays a Church's Bills (spec #1551, section 2). */
export interface BillingProfile {
  legalName: string;
  documentType: BillingDocumentType;
  /** Uppercase, no mask. */
  document: string;
  email: string;
  address: BillingAddress;
}

/** The form's starting point while none is saved: what Core already knows. */
export interface BillingProfilePrefill {
  legalName: string | null;
  documentType: BillingDocumentType | null;
  document: string | null;
  email: null;
  /** The Main Address; its `cep` may be missing. */
  address: ChurchPostalAddress | null;
}

/** A saved profile, or the prefill and "not saved". */
export type BillingProfileRead =
  | { saved: true; savedAt: Instant; profile: BillingProfile }
  | { saved: false; prefill: BillingProfilePrefill };

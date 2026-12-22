import type {
  GetBillingProfile200,
  SaveBillingProfileBody,
} from '@/infrastructure/api/churchAPI.schemas';

export interface BillingProfilePanelProps {
  profile: GetBillingProfile200;
}

export interface BillingProfileDialogProps {
  profile: GetBillingProfile200;
  onClose: () => void;
}

/** The dialog's fields as typed; empty strings until filled. */
export interface BillingProfileDraft {
  legalName: string;
  documentType: SaveBillingProfileBody['documentType'] | '';
  document: string;
  email: string;
  street: string;
  number: string;
  complement: string;
  bairro: string;
  city: string;
  uf: SaveBillingProfileBody['address']['uf'] | '';
  cep: string;
}

export interface DraftOfInput {
  profile: GetBillingProfile200;
}

export interface BodyOfInput {
  draft: BillingProfileDraft;
}

export interface AddressLineInput {
  address: NonNullable<GetBillingProfile200['address']>;
}

export interface MemberRangeTextInput {
  memberCount: number;
  memberRange: { from: number; upTo: number | null };
}

export interface MaskedDocumentInput {
  /** Uppercase, no mask. */
  document: string;
}

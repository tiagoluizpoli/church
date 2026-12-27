import type { ReactNode } from 'react';
import type {
  GetBillingProfile200,
  SaveBillingProfileBody,
} from '@/infrastructure/api/churchAPI.schemas';

export interface BillingPageProps {
  /** A Module's name on screen. */
  nameOf: (module: string) => string;
  /** Panels from other features, which the route places at the foot of the page. */
  children?: ReactNode;
}

export interface MissingProfileAlertProps {
  /** Away from Faturamento (on Módulos), a link to it. */
  linksToBilling?: boolean;
}

export interface AddProfileButtonProps {
  /** Tells what holds the button to stay while its dialog is open. */
  onEditingChange?: (editing: boolean) => void;
}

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

export interface MissingFieldsInput {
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

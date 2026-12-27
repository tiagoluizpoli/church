import type { ReactNode } from 'react';
import type {
  GetBillingProfile200,
  SaveBillingProfileBody,
} from '@/infrastructure/api/churchAPI.schemas';
import type { CepAddress } from '@/shared/church-settings/cep-client.types';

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

/** The fields a CEP fills in. */
export type CepField = 'street' | 'bairro' | 'city' | 'uf';

export type CepFillStatus =
  | 'idle'
  | 'loading'
  | 'filled'
  | 'notFound'
  | 'failed';

export interface UseCepFillInput {
  /** The CEP the address on screen already belongs to. */
  initialCep: string;
  onFound: (found: CepAddress) => void;
}

export interface CepFill {
  status: CepFillStatus;
  /** What the CEP field holds now: 8 digits are looked up at once. */
  change: (cep: string) => void;
}

export interface FillAddressInput {
  draft: BillingProfileDraft;
  found: CepAddress;
  /** Typed by hand since the dialog opened: kept. */
  typed: ReadonlySet<string>;
  /** Put there by an earlier CEP: goes when this one has nothing for it. */
  filled: ReadonlySet<string>;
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

import type { CepAddress } from '@/features/core/church-settings/cep-client.types';
import type {
  AddressDraft,
  AddressReplacement,
} from '@/features/core/church-settings/church-settings-form.types';
import type {
  LatLng,
  PickedPlace,
} from '@/features/core/church-settings/google-maps.types';
import type { GetChurchAddressUsage200 } from '@/infrastructure/api/churchAPI.schemas';

export type FieldErrors = Record<string, string>;

export interface DraftFields {
  label: string;
  street: string;
  number: string;
  noNumber: boolean;
  complement: string;
  bairro: string;
  city: string;
  uf: string;
  cep: string;
  isPublic: boolean;
  latitude: number | null;
  longitude: number | null;
  pinSource: AddressDraft['pinSource'];
  /** The Google place the fields came from; kept only while street, number and city stay as picked. */
  picked: PickedOrigin | null;
}

/** What a Google pick filled, to tell whether the admin changed it since. */
export interface PickedOrigin {
  placeId: string;
  street: string;
  number: string;
  city: string;
}

/** An address the admin asked to delete, with where it is still used. */
export interface PendingDeletion {
  address: AddressDraft;
  usage: GetChurchAddressUsage200;
}

export interface ToFieldsInput {
  address: AddressDraft | null;
}

export interface ProposePinInput {
  proposed: LatLng;
  pinSource: 'google' | 'cep';
}

export interface SetPinInput {
  moved: LatLng | null;
  pinSource: 'admin' | null;
}

export type SearchStatus =
  | 'idle'
  | 'loading'
  | 'invalid'
  | 'cepOnly'
  | 'notFound'
  | 'failed'
  | 'none'
  | 'mapsFailed';

export interface AddressSearchProps {
  mapsEnabled: boolean;
  onCep: (found: CepAddress) => void;
  onPlace: (place: PickedPlace) => void;
  onManual: () => void;
}

export interface AddressDialogProps {
  /** `undefined` closed, `null` adding, a draft editing it. */
  editing: AddressDraft | null | undefined;
  /** This row's refusals from the last save, by field name. */
  errors: FieldErrors;
  onCancel: () => void;
  onConfirm: (fields: DraftFields) => void;
}

/** Which field takes focus when the structured fields appear. */
export type FocusTarget = 'street' | 'number' | 'complement' | null;

export interface DeleteInUseDialogProps {
  address: AddressDraft;
  usage: GetChurchAddressUsage200;
  /** Saved addresses that stay, the possible replacements. */
  options: AddressDraft[];
  onCancel: () => void;
  onConfirm: (replacementId: string | null) => void;
}

export interface StillPickedInput {
  fields: DraftFields;
}

export interface FieldsToDraftInput {
  fields: DraftFields;
  previous: AddressDraft | null;
  key: string;
}

export interface RowErrorsInput {
  errors: FieldErrors;
  index: number;
}

export interface UpdateInput {
  key: string;
  changes: Partial<AddressDraft>;
}

export interface MoveInput {
  index: number;
  by: -1 | 1;
}

export interface AddressDeletion {
  addresses: AddressDraft[];
  replacements?: AddressReplacement[];
}

export interface AddressSectionProps {
  addresses: AddressDraft[];
  errors: FieldErrors;
  replacements: AddressReplacement[];
  /** The addresses as last saved, to name a deleted one. */
  saved: AddressDraft[];
  onChange: (addresses: AddressDraft[]) => void;
  /** A saved address deleted with its replacement; both stage into the save bar together. */
  onDelete: (change: AddressDeletion) => void;
}

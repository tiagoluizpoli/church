import type { TimeOfDay } from '@lunalabs/time';
import type { TemplateTimeBlockDraft } from './planning-admin.types';

export interface LabelChangeInput {
  blockKey: string;
  field: 'label';
  value: string;
}

export interface TimeChangeInput {
  blockKey: string;
  field: 'startTime' | 'endTime';
  value: TimeOfDay;
}

export interface PlaceChangeInput {
  blockKey: string;
  field: 'place';
  value: string;
}

export interface PlaceAddressChangeInput {
  blockKey: string;
  field: 'placeAddressId';
  value: string | null;
}

export interface PublicChangeInput {
  blockKey: string;
  field: 'isPublic';
  value: boolean;
}

export type BlockChangeInput =
  | LabelChangeInput
  | TimeChangeInput
  | PlaceChangeInput
  | PlaceAddressChangeInput
  | PublicChangeInput;

export interface RemoveBlockInput {
  blockKey: string;
}

export interface TemplateTimeBlockRowProps {
  block: TemplateTimeBlockDraft;
  index: number;
  totalBlocks: number;
  /** Inline refusal for this row's label (duplicate, from the server or client). */
  labelError?: string;
  /** Inline refusal for this row's times. */
  timeError?: string;
  onBlockChange: (input: BlockChangeInput) => void;
  onRemoveBlock: (input: RemoveBlockInput) => void;
}

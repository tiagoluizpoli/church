import type { SocialNetwork } from '@church/domain-rules/social-networks';
import type { SocialLinkDraft } from '@/features/core/church-settings/church-settings-form.types';

export type FieldErrors = Record<string, string>;

export interface DetectedNetworkInput {
  url: string;
}

export interface SwitchNetworkInput {
  url: string;
  to: SocialNetwork;
}

export interface RowErrorsInput {
  errors: FieldErrors;
  index: number;
}

export interface MoveInput {
  index: number;
  by: -1 | 1;
}

export interface SocialSectionProps {
  links: SocialLinkDraft[];
  /** The existing Contact Groups, suggested on each row. */
  groups: string[];
  errors: FieldErrors;
  onChange: (links: SocialLinkDraft[]) => void;
}

export interface AddMenuProps {
  onAdd: (url: string) => void;
}

export interface NetworkLabelProps {
  network: SocialNetwork;
}

export interface SocialLinkDialogProps {
  link: SocialLinkDraft;
  adding: boolean;
  groups: string[];
  /** Refusals of this row by field name, e.g. `url`. */
  errors: FieldErrors;
  onCancel: () => void;
  onConfirm: (link: SocialLinkDraft) => void;
}

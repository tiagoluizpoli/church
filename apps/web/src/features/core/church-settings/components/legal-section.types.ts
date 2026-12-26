import type { LegalProfileDraft } from '@/features/core/church-settings/church-settings-form.types';

export interface LegalSectionProps {
  profile: LegalProfileDraft;
  /** Each refused field's message, by field path. */
  errors: Record<string, string>;
  onChange: (profile: LegalProfileDraft) => void;
}

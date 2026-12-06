import type { ReactNode } from 'react';
import type { GetChurchSettings200 } from '@/infrastructure/api/churchAPI.schemas';

/** The page's collapsible sections, in screen order. */
export type SectionKey = 'info' | 'contacts' | 'address' | 'social' | 'legal';

export type SectionOpenState = Record<SectionKey, boolean>;

/** Server field path -> its refusal message. */
export type FieldErrors = Record<string, string>;

export interface SlugErrorInput {
  slug: string;
}

export interface CountInput {
  count: number;
}

export interface AllSectionsInput {
  open: boolean;
}

export interface SectionCardProps {
  id: SectionKey;
  title: string;
  summary: string;
  errors: number;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}

export interface SaveBarProps {
  errorCount: number;
  isSaving: boolean;
  onDiscard: () => void;
  onSave: () => void;
}

export interface ChurchSettingsEditorProps {
  saved: GetChurchSettings200;
}

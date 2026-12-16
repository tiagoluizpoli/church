import type {
  ChurchSettingsForm,
  ContactForm,
  SocialLinkDraft,
} from '@/features/core/church-settings/church-settings-form.types';

export interface ChurchPreviewProps {
  form: ChurchSettingsForm;
  /** Applied at once, so it comes from the saved settings, not the form. */
  logoUrl: string | null;
  /** Set when the preview names itself (beside the sections); the drawer names it instead. */
  titleId?: string;
  /** Renaming or reordering a Contact Group edits the form from here. */
  onChange: (changes: Partial<ChurchSettingsForm>) => void;
}

export interface LogoTileProps {
  name: string;
  logoUrl: string;
  dark: boolean;
}

export interface PreviewContactsProps {
  title: string;
  contacts: ContactForm[];
  testId: string;
}

export interface PreviewPublicProps {
  form: ChurchSettingsForm;
  onChange: ChurchPreviewProps['onChange'];
}

export interface PreviewLinkProps {
  link: SocialLinkDraft;
}

export interface GroupHeadingProps {
  form: ChurchSettingsForm;
  name: string;
  /** Among every named group. */
  position: number;
  count: number;
  onChange: ChurchPreviewProps['onChange'];
}

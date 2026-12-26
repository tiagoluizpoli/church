import type {
  GetChurchSettings200,
  UpdateChurchSettingsBody,
} from '@/infrastructure/api/churchAPI.schemas';

export type AddressBody = UpdateChurchSettingsBody['addresses'][number];

/** Where the references of a deleted saved address go: another address, or `null` for no place. */
export type AddressReplacement = NonNullable<
  UpdateChurchSettingsBody['addressReplacements']
>[number];

/** One Church Address being edited; `key` is the row's stable React key (its id once saved). */
export type AddressDraft = Required<Omit<AddressBody, 'country' | 'id'>> & {
  key: string;
  id: string | null;
};

export type ContactType = 'mobile' | 'landline' | 'email';

/** One Church Contact row as edited; `key` only identifies the row in the list. */
export interface ContactForm {
  key: string;
  type: ContactType;
  value: string;
  description: string;
  isWhatsApp: boolean;
  isPublic: boolean;
  /** *Pessoa ou ministério*; empty means "Da igreja". */
  group: string;
}

export type SavedContact = GetChurchSettings200['contacts'][number];

export interface ToContactFormInput {
  contact: SavedContact;
  index: number;
}

export interface ToContactBodyInput {
  contact: ContactForm;
}

/** One Social Link being edited; the network is never stored, it is detected from the URL. */
export interface SocialLinkDraft {
  key: string;
  url: string;
  /** Empty means no description. */
  description: string;
  /** *Pessoa ou ministério*; empty means "Da igreja". */
  group: string;
}

/** The Church Legal Profile being edited; both text fields empty means none. */
export interface LegalProfileDraft {
  legalName: string;
  /** Typed with or without the mask; the server stores its 14 characters. */
  cnpj: string;
  isPublic: boolean;
}

/** What the screen edits; the server normalises it on save. */
export interface ChurchSettingsForm {
  name: string;
  slug: string;
  /** Empty means no website. */
  website: string;
  /** `null` means "Padrão do app". */
  accentColor: string | null;
  /** In display order. */
  contacts: ContactForm[];
  /** In display order; the server owns the rules on which is main. */
  addresses: AddressDraft[];
  /** Deleted saved addresses still in use, each with its chosen replacement. */
  addressReplacements: AddressReplacement[];
  /** In display order; always public. */
  socialLinks: SocialLinkDraft[];
  /** The saved order of the Contact Groups; the effective order is `groupOrder`. */
  contactGroups: string[];
  legalProfile: LegalProfileDraft;
}

export interface ToChurchSettingsFormInput {
  settings: Pick<
    GetChurchSettings200,
    | 'name'
    | 'slug'
    | 'website'
    | 'accentColor'
    | 'addresses'
    | 'contacts'
    | 'socialLinks'
    | 'contactGroups'
    | 'legalProfile'
  >;
}

export interface PaintableAccentInput {
  value: string | null;
}

export interface ToSaveBodyInput {
  form: ChurchSettingsForm;
  /** Sent only when the slug changed; omitted, the slug stays. */
  slugChanged: boolean;
}

export interface ClearEditedErrorsInput {
  errors: Readonly<Record<string, string>>;
  field: string;
  before: unknown;
  after: unknown;
}

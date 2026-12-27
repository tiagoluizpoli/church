import type { GetChurchModules200 } from '@/infrastructure/api/churchAPI.schemas';

/** The Terms of Use in effect, as the caller reads them; null with none. */
export type ChurchTerms = GetChurchModules200['terms'];

export interface TermsAlertProps {
  terms: NonNullable<ChurchTerms>;
  hasModuleOn: boolean;
  ownerNeededId: string;
}

export interface AnnouncedTermsLineProps {
  announced: NonNullable<NonNullable<ChurchTerms>['announced']>;
}

export interface TermsLinkProps {
  version: string;
}

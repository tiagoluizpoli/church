import type {
  LatestStoredAuthorization,
  StoredAuthorizationState,
} from '@/modules/billing/domain/contracts/infrastructure/pix-automatic.repository';

/** How an ended authorization ended. */
export type EndedAuthorizationState = Exclude<
  StoredAuthorizationState,
  'pending' | 'active'
>;

/** Pix Automático on Faturamento (spec #1551, section 10). */
export type PixAutomaticState = 'not-set-up' | 'pending' | 'active' | 'stopped';

export interface StoppedWorkingInput {
  state: EndedAuthorizationState;
  /** Its first payment had activated it. */
  wasActive: boolean;
}

export interface PixAutomaticStateInput {
  /** The Church's latest authorization of the current provider. */
  latest: LatestStoredAuthorization | null;
}

import type { GetActiveChurchStatus200 } from '@/infrastructure/api/churchAPI.schemas';

export interface ResolvedStatusDiscriminant {
  status: 'resolved';
}

/** The resolved entry-gate status — the same shape the status and select calls both return. */
export type ResolvedActiveChurchStatus = Extract<
  GetActiveChurchStatus200,
  ResolvedStatusDiscriminant
>;

export interface RequireChurchTimezoneInput {
  status: ResolvedActiveChurchStatus;
}

export interface ChurchTimezoneContext {
  churchId: string;
  churchTimezone: string;
}

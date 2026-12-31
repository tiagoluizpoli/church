import type { UnavailableShiftDraft } from '../lib/unavailable-shifts.types';
import type { GetAvailabilityCheck200 } from '@/infrastructure/api/churchAPI.schemas';

export interface LocalAvailabilityDraftInput {
  check: GetAvailabilityCheck200;
  userId: string;
  timeZone: string;
  hasFreshDetail: boolean;
}

export interface DraftSnapshot {
  check: GetAvailabilityCheck200;
  timeZone: string;
  draft: UnavailableShiftDraft;
  awaitingBaseline: boolean;
}

export interface InitialDraft {
  draft: UnavailableShiftDraft;
  fromStorage: boolean;
}

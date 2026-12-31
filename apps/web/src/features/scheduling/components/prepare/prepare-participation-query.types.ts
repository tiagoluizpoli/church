/** The Schedule page's list filters, as its URL search carries them. */
export interface PrepareListSearch {
  day?: string;
  q?: string;
  timeMode?: 'starts' | 'ends' | 'within';
  timeFrom?: string;
  timeTo?: string;
  needsAttention?: boolean;
}

export interface PrepareParticipationQueryInput {
  ministryId: string;
  cycleId: string;
  search: PrepareListSearch;
}

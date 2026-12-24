/** One Courtesy period as the JSON column carries it. */
export interface CourtesyPeriodRow {
  id: string;
  startedAt: string;
  until: string | null;
  endingNoticeSentAt: string | null;
}

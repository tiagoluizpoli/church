export interface ReportsDraftProps {
  /** Told whether there is something here a way off the page would lose. */
  onDraftChange: (hasDraft: boolean) => void;
}

export interface UseReportDraftInput extends ReportsDraftProps {
  hasDraft: boolean;
}

export interface SwapRequestSheetProps {
  assignmentId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The event and when it is, kept in view on both steps. */
  context: string;
  /** Named on the confirmation; null says "your leader". */
  leaderName: string | null;
}

/** The reason first, then the calm confirmation. */
export type SwapRequestSheetStep = 'reason' | 'confirm';

export interface RefusalBody {
  message?: unknown;
}

export interface RefusalBody {
  error?: string;
}

export interface EventCancelDialogProps {
  cycleId: string;
  eventId: string;
  /** Cancels only this block through the nested endpoints. */
  eventTimeBlockId?: string;
  title: string;
  size?: 'touch' | 'icon-xs';
  /** Controlled from a row's ⋯ menu: the dialog opens with this and renders no trigger of its own. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

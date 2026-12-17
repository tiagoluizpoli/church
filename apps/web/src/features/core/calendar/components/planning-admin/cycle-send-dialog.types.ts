export interface CycleSendActionProps {
  cycleId: string;
  cycleName: string;
  eventCount: number;
}

export interface CycleSendDialogProps {
  cycleId: string;
  cycleName: string;
  onClose: () => void;
}

export interface InvalidEvent {
  id: string;
  title: string;
}

export interface RefusalBody {
  error?: string;
  invalidEvents?: InvalidEvent[];
}

export interface RefusalInput {
  error: unknown;
}

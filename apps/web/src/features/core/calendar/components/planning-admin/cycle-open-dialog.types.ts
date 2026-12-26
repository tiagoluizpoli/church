export interface CycleOpenActionProps {
  cycleId: string;
  cycleName: string;
  eventCount: number;
}

export interface CycleOpenDialogProps {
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

export interface RefusalMessageInput extends RefusalInput {
  schedulingOff: boolean;
}

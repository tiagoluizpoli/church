import type { MinistrySchedulingMinutesProps } from '@/features/scheduling/components/ministry-scheduling-minutes.types';
import type {
  GetMinistryScheduling200,
  GetMinistryScheduling200StoppingAfter,
} from '@/infrastructure/api/churchAPI.schemas';

export interface StopEndInput {
  after: NonNullable<GetMinistryScheduling200StoppingAfter>;
  timeZone: string;
}

/** As the texts name it. */
export interface StopEnd {
  date: string;
  cycles: string;
}

export interface MinistrySchedulingSettingsProps {
  ministryId: string;
  /** The Schedule the export dialog came from, to link back to. */
  cycleId?: string;
}

export interface SchedulingUseProps {
  ministryId: string;
  scheduling: GetMinistryScheduling200;
  /** The minutes or the groups hold something not saved. */
  hasDraft: boolean;
}

export interface SchedulingSectionsProps
  extends Omit<MinistrySchedulingMinutesProps, 'onDraftChange'> {
  cycleId?: string;
  onMinutesDraftChange: (hasDraft: boolean) => void;
  onGroupsDraftChange: (hasDraft: boolean) => void;
}

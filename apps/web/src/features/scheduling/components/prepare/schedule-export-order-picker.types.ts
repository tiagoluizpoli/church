import type { ExportOrder } from '@/features/scheduling/components/prepare/schedule-export-preview.types';

export interface ScheduleExportOrderPickerProps {
  /** The order in effect: Data while Separar uses grupo. */
  value: ExportOrder;
  onChange: (order: ExportOrder) => void;
  /** Separar uses grupo: ordering by group would change nothing. */
  splitByGroup: boolean;
}

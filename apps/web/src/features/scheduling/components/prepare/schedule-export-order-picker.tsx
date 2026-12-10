import { Radio } from '@base-ui/react/radio';
import { m } from '@church/i18n/messages';
import type { ScheduleExportOrderPickerProps } from './schedule-export-order-picker.types';
import { Label } from '@/components/ui/label';
import { RadioGroup } from '@/components/ui/radio-group';

/** Ordenar por: date and time (the default), or group by group. */
const ORDERS = [
  { order: 'date', label: m.export_order_date },
  { order: 'group', label: m.export_order_group },
] as const;

/**
 * Ordenar por (#1523), under Separar: Data or Grupo, which never cuts the
 * export. Grupo is offered only to a Ministry with Event groups, and stays
 * off, saying why, while Separar already cuts by grupo.
 */
export function ScheduleExportOrderPicker({
  value,
  onChange,
  splitByGroup,
}: ScheduleExportOrderPickerProps) {
  return (
    <div className="min-w-0 space-y-1">
      <Label id="schedule-export-order">{m.export_order_label()}</Label>
      <RadioGroup
        aria-labelledby="schedule-export-order"
        value={value}
        onValueChange={(next) => {
          const option = ORDERS.find((item) => item.order === next);
          if (option) onChange(option.order);
        }}
        className="schedule-export-tiles"
      >
        {ORDERS.map((option) => (
          <Radio.Root
            key={option.order}
            value={option.order}
            disabled={option.order === 'group' && splitByGroup}
            className="schedule-export-tile justify-center"
          >
            {option.label()}
          </Radio.Root>
        ))}
      </RadioGroup>
      {splitByGroup ? (
        <p className="text-muted-foreground text-xs">
          {m.export_order_group_split_reason()}
        </p>
      ) : null}
    </div>
  );
}

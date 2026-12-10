import { Radio } from '@base-ui/react/radio';
import { m } from '@church/i18n/messages';
import { XIcon } from 'lucide-react';
import type {
  ScheduleExportSplitPickerProps,
  SplitLabelInput,
} from './schedule-export-split-picker.types';
import { Button } from '@/components/ui/button';
import { useFormControlSize } from '@/components/ui/form-control-size';
import { RadioGroup } from '@/components/ui/radio-group';
import type { ExportSplitBy } from '@/features/scheduling/components/prepare/schedule-export-preview.types';
import { ExportSelect } from '@/features/scheduling/components/prepare/schedule-export-select';

const SPLIT_LABELS = {
  group: m.export_split_group,
  week: m.export_split_week,
  sector: m.export_split_sector,
  role: m.export_split_role,
} satisfies Record<ExportSplitBy, () => string>;

/** Once split: everything in one export (the default), or each part on its own. */
const PERS = [
  { per: 'export', label: m.export_per_export },
  { per: 'part', label: m.export_per_part },
] as const;

const NONE = 'none';

export function splitLabel({ split }: SplitLabelInput): string {
  return SPLIT_LABELS[split]();
}

/**
 * Separar: one way, then "+ Separar também por…" for a second one that ✕
 * takes away. Two levels at most and no reordering: to swap them, start
 * over. Once split, Uma exportação or Uma por parte.
 */
export function ScheduleExportSplitPicker({
  options,
  value,
  onChange,
  partCount,
  per,
  onPerChange,
}: ScheduleExportSplitPickerProps) {
  const touch = useFormControlSize() === 'touch';
  const [first, second] = value;
  const others = options.filter((option) => option !== first);
  const asOptions = (ways: readonly ExportSplitBy[]) =>
    ways.map((split) => ({ value: split, label: splitLabel({ split }) }));
  return (
    <div className="min-w-0 space-y-2">
      <ExportSelect
        id="schedule-export-split"
        label={m.export_split_label()}
        value={first ?? NONE}
        options={[
          { value: NONE, label: m.export_split_none() },
          ...asOptions(options),
        ]}
        onChange={(next) => {
          const way = options.find((option) => option === next);
          if (!way) return onChange([]);
          // The second level keeps its way unless the first takes it.
          onChange(second && second !== way ? [way, second] : [way]);
        }}
      />
      {first && second ? (
        <div className="flex items-end gap-1">
          <ExportSelect
            id="schedule-export-split-second"
            label={m.export_split_second_label()}
            value={second}
            options={asOptions(others)}
            onChange={(next) => {
              const way = others.find((option) => option === next);
              if (way) onChange([first, way]);
            }}
            className="flex-1"
          />
          <Button
            variant="ghost"
            size={touch ? 'icon-touch' : 'icon'}
            aria-label={m.export_split_remove_second()}
            onClick={() => onChange([first])}
          >
            <XIcon />
          </Button>
        </div>
      ) : first && others[0] ? (
        <Button
          variant="ghost"
          className="-ml-2.5"
          onClick={() => onChange([first, others[0] as ExportSplitBy])}
        >
          {m.export_split_add()}
        </Button>
      ) : null}
      {first ? (
        <>
          {partCount !== undefined ? (
            <p role="status" className="text-muted-foreground text-xs">
              {partCount === 1
                ? m.export_split_parts_one()
                : m.export_split_parts_other({ count: String(partCount) })}
            </p>
          ) : null}
          <RadioGroup
            aria-label={m.export_per_label()}
            value={per}
            onValueChange={(next) => {
              const option = PERS.find((item) => item.per === next);
              if (option) onPerChange(option.per);
            }}
            className="schedule-export-tiles"
          >
            {PERS.map((option) => (
              <Radio.Root
                key={option.per}
                value={option.per}
                className="schedule-export-tile justify-center"
              >
                {option.label()}
              </Radio.Root>
            ))}
          </RadioGroup>
        </>
      ) : null}
    </div>
  );
}

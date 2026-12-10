import { Radio } from '@base-ui/react/radio';
import { exportPerAllowed } from '@church/domain-rules/schedule-export-per';
import { m } from '@church/i18n/messages';
import { XIcon } from 'lucide-react';
import type {
  PerGlyphProps,
  PerTilesProps,
  ScheduleExportSplitPickerProps,
  SplitLabelInput,
} from './schedule-export-split-picker.types';
import { Button } from '@/components/ui/button';
import { useFormControlSize } from '@/components/ui/form-control-size';
import { RadioGroup } from '@/components/ui/radio-group';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import type { ExportSplitBy } from '@/features/scheduling/components/prepare/schedule-export-preview.types';
import { ExportSelect } from '@/features/scheduling/components/prepare/schedule-export-select';

const SPLIT_LABELS = {
  group: m.export_split_group,
  week: m.export_split_week,
  sector: m.export_split_sector,
  role: m.export_split_role,
} satisfies Record<ExportSplitBy, () => string>;

/**
 * Once split: the parts one after another (the default), each starting a
 * new image or page, or each in its own files. A PDF says page for image.
 */
const PERS = [
  {
    per: 'together',
    label: () => m.export_per_together(),
    hint: (pdf: boolean) =>
      pdf ? m.export_per_together_hint_pdf() : m.export_per_together_hint(),
  },
  {
    per: 'export',
    label: (pdf: boolean) =>
      pdf ? m.export_per_export_pdf() : m.export_per_export(),
    hint: (pdf: boolean) =>
      pdf ? m.export_per_export_hint_pdf() : m.export_per_export_hint(),
  },
  {
    per: 'part',
    label: () => m.export_per_part(),
    hint: () => m.export_per_part_hint(),
  },
] as const;

const NONE = 'none';

export function splitLabel({ split }: SplitLabelInput): string {
  return SPLIT_LABELS[split]();
}

/**
 * A drawing of how the parts come out: one frame with the parts stacked
 * (Juntas), two pages (Por imagem), two files each downloaded (Por arquivo).
 */
function PerGlyph({ per }: PerGlyphProps) {
  if (per === 'part') {
    return (
      <svg
        aria-hidden
        className="schedule-export-per-glyph"
        data-per={per}
        viewBox="0 0 32 22"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path d="M2.5 1.5h7l3 3v9.5h-10zM9.5 1.5v3h3M19.5 1.5h7l3 3v9.5h-10zM26.5 1.5v3h3" />
        <path d="M7.5 16.5v4M5.8 18.8l1.7 1.7 1.7-1.7M24.5 16.5v4M22.8 18.8l1.7 1.7 1.7-1.7" />
      </svg>
    );
  }
  return (
    <span aria-hidden className="schedule-export-per-glyph" data-per={per}>
      <i />
      <i />
    </span>
  );
}

/**
 * How one way's parts come out: a segmented control, each choice a drawing
 * and a word, the whole sentence in a tooltip. A phone has no hover: there
 * the chosen one's sentence shows under it; a computer keeps it for screen
 * readers. The second way never separates more than the first: those
 * choices are off, the tooltip saying why.
 */
function PerTiles({
  level,
  split,
  value,
  outer,
  onChange,
  pdf,
}: PerTilesProps) {
  const touch = useFormControlSize() === 'touch';
  const hintId = `schedule-export-per-hint-${level}`;
  return (
    <>
      <RadioGroup
        aria-label={m.export_per_level_label({
          split: splitLabel({ split }).toLocaleLowerCase(),
        })}
        aria-describedby={hintId}
        value={value}
        onValueChange={(next) => {
          const option = PERS.find((item) => item.per === next);
          if (option) onChange(option.per);
        }}
        className="schedule-export-segments"
      >
        {PERS.map((option) => {
          const allowed = exportPerAllowed({ outer, per: option.per });
          return (
            <Tooltip key={option.per}>
              <TooltipTrigger
                render={
                  <Radio.Root
                    value={option.per}
                    disabled={!allowed}
                    className="schedule-export-segment"
                  />
                }
              >
                <PerGlyph per={option.per} />
                {option.label(pdf)}
              </TooltipTrigger>
              <TooltipContent>
                {allowed ? option.hint(pdf) : m.export_per_not_inside()}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </RadioGroup>
      <p
        id={hintId}
        className={touch ? 'text-muted-foreground text-xs' : 'sr-only'}
      >
        {PERS.find((option) => option.per === value)?.hint(pdf)}
      </p>
    </>
  );
}

/**
 * Separar: one way, then "+ Separar também por…" for a second one that ✕
 * takes away. Two levels at most and no reordering: to swap them, start
 * over. Under each way, how its parts come out (`PerTiles`).
 */
export function ScheduleExportSplitPicker({
  options,
  value,
  onChange,
  partCount,
  per,
  onPerChange,
  pdf,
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
      {first ? (
        <PerTiles
          level={0}
          split={first}
          value={per[0] ?? 'together'}
          onChange={(choice) => onPerChange({ level: 0, per: choice })}
          pdf={pdf}
        />
      ) : null}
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
      ) : null}
      {first && second ? (
        <PerTiles
          level={1}
          split={second}
          value={per[1] ?? 'together'}
          outer={per[0] ?? 'together'}
          onChange={(choice) => onPerChange({ level: 1, per: choice })}
          pdf={pdf}
        />
      ) : first && others[0] ? (
        <Button
          variant="ghost"
          className="-ml-2.5"
          onClick={() => onChange([first, others[0] as ExportSplitBy])}
        >
          {m.export_split_add()}
        </Button>
      ) : null}
      {first && partCount !== undefined ? (
        <p role="status" className="text-muted-foreground text-xs">
          {partCount === 1
            ? m.export_split_parts_one()
            : m.export_split_parts_other({ count: String(partCount) })}
        </p>
      ) : null}
    </div>
  );
}

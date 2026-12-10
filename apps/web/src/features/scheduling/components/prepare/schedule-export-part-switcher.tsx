import { m } from '@church/i18n/messages';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import type { ScheduleExportPartSwitcherProps } from './schedule-export-part-switcher.types';
import { Button } from '@/components/ui/button';
import { useFormControlSize } from '@/components/ui/form-control-size';

/** Up to this many parts show as a row of buttons; more, as a ‹ › stepper. */
const MAX_PART_BUTTONS = 8;

/**
 * Uma por parte's switcher above the preview: the part shown, picked from a
 * row of its names, or stepped through ‹ › past 8 parts, the last wrapping
 * round to the first.
 */
export function ScheduleExportPartSwitcher({
  names,
  value,
  onChange,
}: ScheduleExportPartSwitcherProps) {
  const touch = useFormControlSize() === 'touch';
  const count = names.length;
  if (count <= MAX_PART_BUTTONS) {
    return (
      <fieldset
        aria-label={m.export_parts_label()}
        className="flex flex-wrap gap-2"
      >
        {names.map((name, index) => {
          const part = index + 1;
          return (
            <Button
              // Parts have no id; their order is fixed by the split.
              key={part}
              variant={part === value ? 'default' : 'outline'}
              aria-pressed={part === value}
              onClick={() => onChange(part)}
            >
              {name}
            </Button>
          );
        })}
      </fieldset>
    );
  }
  const iconSize = touch ? 'icon-touch' : 'icon';
  return (
    <fieldset
      aria-label={m.export_parts_label()}
      className="flex items-center gap-2"
    >
      <Button
        variant="outline"
        size={iconSize}
        aria-label={m.export_part_previous()}
        onClick={() => onChange(value === 1 ? count : value - 1)}
      >
        <ChevronLeftIcon />
      </Button>
      <p aria-live="polite" className="min-w-0 flex-1 text-sm">
        <span className="block truncate font-semibold">{names[value - 1]}</span>
        <span className="block text-muted-foreground text-xs">
          {m.export_part_position({
            part: String(value),
            count: String(count),
          })}
        </span>
      </p>
      <Button
        variant="outline"
        size={iconSize}
        aria-label={m.export_part_next()}
        onClick={() => onChange(value === count ? 1 : value + 1)}
      >
        <ChevronRightIcon />
      </Button>
    </fieldset>
  );
}

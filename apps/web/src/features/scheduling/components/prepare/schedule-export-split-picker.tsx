import { m } from '@church/i18n/messages';
import { ArrowDownIcon, ArrowUpIcon, ChevronDownIcon } from 'lucide-react';
import { useState } from 'react';
import type {
  ScheduleExportSplitPickerProps,
  SplitLabelInput,
  SplitMoveInput,
} from './schedule-export-split-picker.types';
import { Button } from '@/components/ui/button';
import { useFormControlSize } from '@/components/ui/form-control-size';
import { Label } from '@/components/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import type { ExportSplitBy } from '@/features/scheduling/components/prepare/schedule-export-preview.types';
import { cn } from '@/lib/utils';

const SPLIT_LABELS = {
  group: m.export_split_group,
  week: m.export_split_week,
  sector: m.export_split_sector,
  role: m.export_split_role,
} satisfies Record<ExportSplitBy, () => string>;

export function splitLabel({ split }: SplitLabelInput): string {
  return SPLIT_LABELS[split]();
}

/**
 * Separar: tick the ways to split in priority order; each tick takes the next
 * number, unticking renumbers the rest, and the arrows reorder without
 * starting over. Nothing ticked keeps one part.
 */
export function ScheduleExportSplitPicker({
  options,
  value,
  onChange,
  partCount,
}: ScheduleExportSplitPickerProps) {
  const [open, setOpen] = useState(false);
  const touch = useFormControlSize() === 'touch';
  const iconSize = touch ? 'icon-touch' : 'icon';
  const summary =
    value.length > 0
      ? value.map((split) => splitLabel({ split })).join(' › ')
      : m.export_split_none();
  // The chosen ways first, in their order; then the rest as they rest.
  const rows = [...value, ...options.filter((split) => !value.includes(split))];
  const toggle = ({ split }: SplitLabelInput) =>
    onChange(
      value.includes(split)
        ? value.filter((chosen) => chosen !== split)
        : [...value, split],
    );
  const move = ({ from, to }: SplitMoveInput) => {
    const next = [...value];
    [next[from], next[to]] = [
      next[to] as ExportSplitBy,
      next[from] as ExportSplitBy,
    ];
    onChange(next);
  };
  return (
    <div className="min-w-0 space-y-1">
      <Label aria-hidden>{m.export_split_label()}</Label>
      {/* Popover's focus guards land beside the trigger: keep them in a box of its own. */}
      <div className={cn('relative flex', touch ? 'h-11' : 'h-8')}>
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={
              <Button
                variant="outline"
                aria-label={`${m.export_split_label()} ${summary}`}
                className="w-full justify-between font-normal"
              />
            }
          >
            <span className="truncate">{summary}</span>
            <ChevronDownIcon className="text-muted-foreground" />
          </PopoverTrigger>
          <PopoverContent
            align="start"
            className="w-[min(20rem,calc(100vw-2rem))] gap-2 text-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="font-medium">{m.export_split_heading()}</p>
              <Button
                variant="ghost"
                size="sm"
                disabled={value.length === 0}
                onClick={() => onChange([])}
              >
                {m.export_split_clear()}
              </Button>
            </div>
            <p className="text-muted-foreground text-xs">
              {m.export_split_hint()}
            </p>
            <ul className="space-y-0.5">
              {rows.map((split) => {
                const position = value.indexOf(split);
                const chosen = position >= 0;
                const label = splitLabel({ split });
                return (
                  <li key={split} className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-pressed={chosen}
                      onClick={() => toggle({ split })}
                      className={cn(
                        'radius-control flex min-h-11 flex-1 items-center gap-2.5 px-2 text-start outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring md:min-h-8',
                        chosen && 'font-medium',
                      )}
                    >
                      <span
                        aria-hidden
                        className={cn(
                          'flex size-5 shrink-0 items-center justify-center rounded-full border text-xs tabular-nums',
                          chosen
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-input',
                        )}
                      >
                        {chosen ? position + 1 : null}
                      </span>
                      {label}
                    </button>
                    {chosen && value.length > 1 ? (
                      <>
                        <Button
                          variant="ghost"
                          size={iconSize}
                          aria-label={m.export_split_move_up({ option: label })}
                          disabled={position === 0}
                          onClick={() =>
                            move({ from: position, to: position - 1 })
                          }
                        >
                          <ArrowUpIcon />
                        </Button>
                        <Button
                          variant="ghost"
                          size={iconSize}
                          aria-label={m.export_split_move_down({
                            option: label,
                          })}
                          disabled={position === value.length - 1}
                          onClick={() =>
                            move({ from: position, to: position + 1 })
                          }
                        >
                          <ArrowDownIcon />
                        </Button>
                      </>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {value.length > 0 && partCount !== undefined ? (
              <p role="status" className="border-t pt-2 text-muted-foreground">
                {partCount === 1
                  ? m.export_split_parts_one()
                  : m.export_split_parts_other({ count: String(partCount) })}
              </p>
            ) : null}
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}

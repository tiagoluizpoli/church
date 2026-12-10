import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { ExportSelectProps } from '@/features/scheduling/components/prepare/schedule-export.types';
import { cn } from '@/lib/utils';

/** One setting of the export dialog: a label over a select of its options. */
export function ExportSelect({
  id,
  label,
  value,
  options,
  onChange,
  className,
  disabled = false,
  hint,
}: ExportSelectProps) {
  return (
    <div className={cn('min-w-0 space-y-1', className)}>
      <Label id={id}>{label}</Label>
      <Select
        value={value}
        disabled={disabled}
        onValueChange={(next) => {
          if (next) onChange(next);
        }}
      >
        <SelectTrigger aria-labelledby={id} className="w-full">
          <SelectValue>
            {options.find((option) => option.value === value)?.label}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
    </div>
  );
}

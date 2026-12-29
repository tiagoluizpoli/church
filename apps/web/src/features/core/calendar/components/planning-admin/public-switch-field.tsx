import { m } from '@church/i18n/messages';
import type { PublicSwitchFieldProps } from './public-switch-field.types';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';

/** Público of one Time block, with what it does. */
export function PublicSwitchField({
  id,
  testIdPrefix,
  checked,
  disabled,
  onCheckedChange,
}: PublicSwitchFieldProps) {
  return (
    <div className="space-y-1" data-testid={`${testIdPrefix}-public-fields`}>
      <Label id={`${id}-label`}>{m.event_templates_block_public()}</Label>
      <div className="flex min-h-8 items-center gap-2 max-md:min-h-11">
        <Switch
          id={id}
          aria-labelledby={`${id}-label`}
          aria-describedby={`${id}-hint`}
          data-testid={`${testIdPrefix}-public-switch`}
          checked={checked}
          disabled={disabled}
          onCheckedChange={onCheckedChange}
        />
        <span id={`${id}-hint`} className="text-muted-foreground text-xs">
          {m.event_templates_block_public_hint()}
        </span>
      </div>
    </div>
  );
}

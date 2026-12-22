import { m } from '@church/i18n/messages';
import { SlidersHorizontal } from 'lucide-react';
import { useId, useState } from 'react';
import { DatePickerField } from '@/components/date-picker-field';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import type { NotificationFilterBarProps } from '@/features/core/notifications/components/notification-filter-bar.types';
import { useNotificationMinistryOptions } from '@/features/core/notifications/hooks/use-notification-ministry-options';
import {
  drawerFilterCount,
  isNotificationFiltered,
} from '@/features/core/notifications/lib/notification-filters';
import { MD_MEDIA_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import type { GetNotificationsCategory } from '@/infrastructure/api/churchAPI.schemas';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { useNotificationCatalog } from '@/shared/components/notification-catalog';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { pluralMessage } from '@/shared/utils/plural';

const ALL = 'all';
const FIELD = 'flex flex-col gap-1.5';
const TRIGGER = 'min-h-11 w-full md:min-h-0 md:w-48';

function CategorySelect({ filters, onChange }: NotificationFilterBarProps) {
  const id = useId();
  const { categories } = useNotificationCatalog();
  const { access } = useCallerCapabilities();
  const churchId = useCallerCapabilitiesScope()?.churchId ?? '';
  // A category for some people only (Faturamento) waits for the rules to show.
  const offered = Object.entries(categories).filter(
    ([, { offeredTo }]) => offeredTo?.({ access, churchId }) ?? true,
  );
  return (
    <div className={FIELD}>
      <Label htmlFor={id}>{m.notification_filter_category()}</Label>
      <Select
        value={filters.category ?? ALL}
        onValueChange={(value) => {
          const { category: _drop, ...rest } = filters;
          onChange(
            value && value !== ALL
              ? { ...rest, category: value as GetNotificationsCategory }
              : rest,
          );
        }}
      >
        <SelectTrigger id={id} className={TRIGGER}>
          <SelectValue>
            {filters.category
              ? categories[filters.category].label()
              : m.notification_filter_all()}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{m.notification_filter_all()}</SelectItem>
          {offered.map(([category, { label }]) => (
            <SelectItem key={category} value={category}>
              {label()}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function MinistrySelect({ filters, onChange }: NotificationFilterBarProps) {
  const id = useId();
  const options = useNotificationMinistryOptions();
  return (
    <div className={FIELD}>
      <Label htmlFor={id}>{m.notification_filter_ministry()}</Label>
      <Select
        value={filters.ministryId ?? ALL}
        onValueChange={(value) => {
          const { ministryId: _drop, ...rest } = filters;
          onChange(
            value && value !== ALL ? { ...rest, ministryId: value } : rest,
          );
        }}
      >
        <SelectTrigger id={id} className={TRIGGER}>
          <SelectValue>
            {options.find(({ id: optionId }) => optionId === filters.ministryId)
              ?.name ?? m.notification_filter_all()}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{m.notification_filter_all()}</SelectItem>
          {options.map((ministry) => (
            <SelectItem key={ministry.id} value={ministry.id}>
              {ministry.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** De and Até bound each other, so an Até before De can't be picked. */
function PeriodFields({ filters, onChange }: NotificationFilterBarProps) {
  const id = useId();
  const without = (key: 'from' | 'to') => {
    const { [key]: _drop, ...rest } = filters;
    return rest;
  };
  return (
    <fieldset className={FIELD}>
      <legend id={`${id}-period`} className="mb-1.5 text-xs leading-none">
        {m.notification_filter_period()}
      </legend>
      <div className="flex items-center gap-2">
        <span id={`${id}-from-label`} className="sr-only">
          {m.notification_filter_from()}
        </span>
        <div className="min-w-0 flex-1 md:w-40 md:flex-none">
          <DatePickerField
            id={`${id}-from`}
            aria-labelledby={`${id}-period ${id}-from-label ${id}-from`}
            placeholder={m.notification_filter_from()}
            value={filters.from ?? ''}
            maxDate={filters.to}
            onChange={(from) => onChange({ ...filters, from })}
            onClear={() => onChange(without('from'))}
          />
        </div>
        <span aria-hidden className="text-muted-foreground text-sm">
          –
        </span>
        <span id={`${id}-to-label`} className="sr-only">
          {m.notification_filter_to()}
        </span>
        <div className="min-w-0 flex-1 md:w-40 md:flex-none">
          <DatePickerField
            id={`${id}-to`}
            aria-labelledby={`${id}-period ${id}-to-label ${id}-to`}
            placeholder={m.notification_filter_to()}
            value={filters.to ?? ''}
            minDate={filters.from}
            onChange={(to) => onChange({ ...filters, to })}
            onClear={() => onChange(without('to'))}
          />
        </div>
      </div>
    </fieldset>
  );
}

function UnreadSwitch({ filters, onChange }: NotificationFilterBarProps) {
  const id = useId();
  return (
    <div className="flex min-h-11 items-center gap-2 md:min-h-8">
      <Switch
        id={id}
        checked={filters.unread === true}
        onCheckedChange={(checked) => {
          const { unread: _drop, ...rest } = filters;
          onChange(checked ? { ...rest, unread: true } : rest);
        }}
      />
      <Label htmlFor={id}>{m.notification_filter_unread()}</Label>
    </div>
  );
}

function activeFiltersLabel(count: number): string {
  return pluralMessage({
    count,
    one: () => m.notification_filters_active_one(),
    other: () => m.notification_filters_active_other({ count }),
  });
}

/** Phone: "Só não lidas" stays in view; Tipo, Ministério and Período sit in a drawer. */
function PhoneFilters({ filters, onChange }: NotificationFilterBarProps) {
  const [open, setOpen] = useState(false);
  const count = drawerFilterCount(filters);
  const props = { filters, onChange };
  return (
    <div className="flex items-center justify-between gap-3">
      <UnreadSwitch {...props} />
      <Button
        type="button"
        variant="outline"
        className="min-h-11"
        onClick={() => setOpen(true)}
      >
        <SlidersHorizontal />
        {m.notification_filters_open()}
        {count > 0 ? (
          <>
            <span className="sr-only">{`, ${activeFiltersLabel(count)}`}</span>
            <Badge aria-hidden className="tabular-nums">
              {count}
            </Badge>
          </>
        ) : null}
      </Button>
      <ResponsiveFormSurface
        open={open}
        onOpenChange={setOpen}
        title={m.notification_filters_open()}
        description={m.notification_filters_drawer_description()}
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={count === 0}
              onClick={() => onChange(filters.unread ? { unread: true } : {})}
            >
              {m.notification_filters_clear()}
            </Button>
            <Button type="button" onClick={() => setOpen(false)}>
              {m.notification_filters_done()}
            </Button>
          </div>
        }
      >
        <div className="grid gap-4">
          <CategorySelect {...props} />
          <MinistrySelect {...props} />
          <PeriodFields {...props} />
        </div>
      </ResponsiveFormSurface>
    </div>
  );
}

/**
 * The Notifications page's filters, under its intro. Every change goes to the
 * address and from there to the server; nothing is filtered here.
 */
export function NotificationFilterBar(props: NotificationFilterBarProps) {
  const isDesktop = useMediaQuery(MD_MEDIA_QUERY);
  return (
    <search aria-label={m.notification_filters_label()}>
      {isDesktop ? (
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <CategorySelect {...props} />
          <MinistrySelect {...props} />
          <PeriodFields {...props} />
          <UnreadSwitch {...props} />
          {isNotificationFiltered(props.filters) ? (
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 md:min-h-8"
              onClick={() => props.onChange({})}
            >
              {m.notification_filters_clear_all()}
            </Button>
          ) : null}
        </div>
      ) : (
        <PhoneFilters {...props} />
      )}
    </search>
  );
}

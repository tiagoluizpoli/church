import { Combobox as ComboboxPrimitive } from '@base-ui/react/combobox';
import { CheckIcon, ChevronDownIcon, SearchIcon } from 'lucide-react';
import { useFormControlSize } from '@/components/ui/form-control-size';
import {
  SELECT_ITEM_CLASS,
  SELECT_POPUP_CLASS,
  SELECT_TRIGGER_CLASS,
  SELECT_TRIGGER_TOUCH_CLASS,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';

// The shadcn combobox recipe on Base UI, in its "popup" form: a Select-looking trigger that opens a list with its own
// search field. It filters the items it was given; a list that must search the server needs its own `filteredItems`.

const Combobox = ComboboxPrimitive.Root;
const ComboboxValue = ComboboxPrimitive.Value;
const ComboboxCollection = ComboboxPrimitive.Collection;

function ComboboxTrigger({
  className,
  children,
  ...props
}: ComboboxPrimitive.Trigger.Props) {
  // Honours the surrounding `FormControlSizeProvider`, as `SelectTrigger` does.
  const contextSize = useFormControlSize();
  return (
    <ComboboxPrimitive.Trigger
      data-slot="combobox-trigger"
      data-size="default"
      className={cn(
        SELECT_TRIGGER_CLASS,
        contextSize === 'touch' && SELECT_TRIGGER_TOUCH_CLASS,
        className,
      )}
      {...props}
    >
      <span data-slot="select-value">{children}</span>
      <ChevronDownIcon className="pointer-events-none size-4 text-muted-foreground" />
    </ComboboxPrimitive.Trigger>
  );
}

/** Always opens below its trigger, start-aligned, as every house Select does. */
function ComboboxContent({
  className,
  children,
  side = 'bottom',
  sideOffset = 4,
  align = 'start',
  alignOffset = 0,
  ...props
}: ComboboxPrimitive.Popup.Props &
  Pick<
    ComboboxPrimitive.Positioner.Props,
    'align' | 'alignOffset' | 'side' | 'sideOffset'
  >) {
  return (
    <ComboboxPrimitive.Portal>
      <ComboboxPrimitive.Positioner
        side={side}
        sideOffset={sideOffset}
        align={align}
        alignOffset={alignOffset}
        className="isolate z-50"
      >
        <ComboboxPrimitive.Popup
          data-slot="combobox-content"
          className={cn(
            SELECT_POPUP_CLASS,
            'flex max-h-[min(24rem,var(--available-height))] flex-col',
            className,
          )}
          {...props}
        >
          {children}
        </ComboboxPrimitive.Popup>
      </ComboboxPrimitive.Positioner>
    </ComboboxPrimitive.Portal>
  );
}

/** The search field at the top of the open list. */
function ComboboxInput({ className, ...props }: ComboboxPrimitive.Input.Props) {
  const contextSize = useFormControlSize();
  return (
    <div
      data-slot="combobox-input-wrapper"
      className="flex shrink-0 items-center gap-2 border-border border-b px-2.5"
    >
      <SearchIcon
        aria-hidden
        className="size-4 shrink-0 text-muted-foreground"
      />
      <ComboboxPrimitive.Input
        data-slot="combobox-input"
        className={cn(
          'h-9 w-full min-w-0 bg-transparent text-xs outline-none placeholder:text-muted-foreground',
          contextSize === 'touch' && 'h-11 text-base',
          className,
        )}
        {...props}
      />
    </div>
  );
}

function ComboboxList({ className, ...props }: ComboboxPrimitive.List.Props) {
  return (
    <ComboboxPrimitive.List
      data-slot="combobox-list"
      className={cn(
        'min-h-0 flex-1 scroll-py-1 overflow-y-auto p-1 data-empty:hidden',
        className,
      )}
      {...props}
    />
  );
}

function ComboboxItem({
  className,
  children,
  ...props
}: ComboboxPrimitive.Item.Props) {
  const contextSize = useFormControlSize();
  return (
    <ComboboxPrimitive.Item
      data-slot="combobox-item"
      className={cn(
        SELECT_ITEM_CLASS,
        'data-highlighted:bg-accent data-highlighted:text-accent-foreground',
        contextSize === 'touch' && 'min-h-11 text-sm',
        className,
      )}
      {...props}
    >
      <span className="flex flex-1 gap-2 whitespace-nowrap">{children}</span>
      <ComboboxPrimitive.ItemIndicator
        render={
          <span className="pointer-events-none absolute right-2 flex size-4 items-center justify-center" />
        }
      >
        <CheckIcon className="pointer-events-none" />
      </ComboboxPrimitive.ItemIndicator>
    </ComboboxPrimitive.Item>
  );
}

function ComboboxGroup({ className, ...props }: ComboboxPrimitive.Group.Props) {
  return (
    <ComboboxPrimitive.Group
      data-slot="combobox-group"
      className={cn('scroll-my-1', className)}
      {...props}
    />
  );
}

function ComboboxLabel({
  className,
  ...props
}: ComboboxPrimitive.GroupLabel.Props) {
  return (
    <ComboboxPrimitive.GroupLabel
      data-slot="combobox-label"
      className={cn('px-2.5 py-2 text-muted-foreground text-xs', className)}
      {...props}
    />
  );
}

function ComboboxSeparator({
  className,
  ...props
}: ComboboxPrimitive.Separator.Props) {
  return (
    <ComboboxPrimitive.Separator
      data-slot="combobox-separator"
      className={cn('pointer-events-none -mx-1 my-1 h-px bg-border', className)}
      {...props}
    />
  );
}

function ComboboxEmpty({ className, ...props }: ComboboxPrimitive.Empty.Props) {
  return (
    <ComboboxPrimitive.Empty
      data-slot="combobox-empty"
      className={cn(
        'px-2.5 text-muted-foreground text-xs not-empty:py-3',
        className,
      )}
      {...props}
    />
  );
}

export {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  ComboboxSeparator,
  ComboboxTrigger,
  ComboboxValue,
};

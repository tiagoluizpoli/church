import { Combobox as ComboboxPrimitive } from '@base-ui/react/combobox';
import { m } from '@church/i18n/messages';
import { useState } from 'react';
import type {
  MinistrySelectGroup,
  MinistrySelectOption,
  MinistrySelectProps,
} from './ministry-select.types';
import {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  ComboboxSeparator,
  ComboboxTrigger,
} from '@/components/ui/combobox';
import { cn } from '@/lib/utils';

function optionLabel(option: MinistrySelectOption): string {
  return option.label;
}

// named-parameters-ignore: Base UI's isItemEqualToValue(itemValue, value) signature
function sameOption(
  option: MinistrySelectOption,
  value: MinistrySelectOption,
): boolean {
  return option.value === value.value;
}

/**
 * The house picker for one Ministry from a long list: a Select-looking trigger whose list searches by name,
 * accent- and case-insensitive. Broad choices ("Todos os ministérios", "Sem ministério") sit in their own group
 * above the Ministries, set apart by a separator, and stay listed whatever is typed: the search filters only the
 * Ministries, and "no results" speaks for that group alone.
 */
export function MinistrySelect({
  id,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  'aria-describedby': ariaDescribedBy,
  'aria-invalid': ariaInvalid,
  ministries,
  broadOptions = [],
  value,
  onValueChange,
  placeholder,
  disabled,
  className,
}: MinistrySelectProps) {
  const { contains } = ComboboxPrimitive.useFilter();
  const [query, setQuery] = useState('');
  const broadValues = new Set(broadOptions.map((option) => option.value));
  // named-parameters-ignore: Base UI's filter(item, query) signature
  const keepBroad = (option: MinistrySelectOption, text: string) =>
    broadValues.has(option.value) || contains(option, text, optionLabel);
  const noMinistryMatches = !ministries.some((ministry) =>
    contains(ministry.name, query),
  );
  const all: MinistrySelectGroup[] = [
    { value: 'broad', items: [...broadOptions] },
    {
      value: 'ministries',
      items: ministries.map((ministry) => ({
        value: ministry.id,
        label: ministry.name,
      })),
    },
  ];
  const groups = all.filter((group) => group.items.length > 0);
  const selected =
    groups
      .flatMap((group) => group.items)
      .find((option) => option.value === value) ?? null;
  const labelled = groups.length > 1;
  // named-parameters-ignore: Base UI's ComboboxList children(item, index) signature
  const renderGroup = (group: MinistrySelectGroup, index: number) => (
    <ComboboxGroup key={group.value} items={group.items}>
      {index > 0 ? <ComboboxSeparator /> : null}
      {labelled && group.value === 'ministries' ? (
        <ComboboxLabel>{m.ministry_select_group()}</ComboboxLabel>
      ) : null}
      <ComboboxCollection>
        {(option: MinistrySelectOption) => (
          <ComboboxItem key={option.value} value={option}>
            {option.label}
          </ComboboxItem>
        )}
      </ComboboxCollection>
    </ComboboxGroup>
  );

  return (
    <Combobox<MinistrySelectOption>
      items={groups}
      value={selected}
      onValueChange={(option) => {
        if (option) onValueChange(option.value);
      }}
      itemToStringLabel={optionLabel}
      filter={keepBroad}
      onInputValueChange={setQuery}
      isItemEqualToValue={sameOption}
      disabled={disabled}
    >
      <ComboboxTrigger
        id={id}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        aria-invalid={ariaInvalid}
        className={className}
        data-placeholder={selected ? undefined : ''}
      >
        {selected?.label ?? placeholder}
      </ComboboxTrigger>
      <ComboboxContent className="min-w-56">
        <ComboboxInput
          aria-label={m.ministry_select_search()}
          placeholder={m.ministry_select_search()}
        />
        <ComboboxList>{renderGroup}</ComboboxList>
        {noMinistryMatches ? (
          <p
            role="status"
            className={cn(
              'px-2.5 py-3 text-muted-foreground text-xs',
              broadValues.size > 0 && 'mx-1 border-t',
            )}
          >
            {m.ministry_select_empty()}
          </p>
        ) : null}
      </ComboboxContent>
    </Combobox>
  );
}

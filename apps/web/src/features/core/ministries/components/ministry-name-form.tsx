import { m } from '@church/i18n/messages';
import { type FormEvent, useId, useState } from 'react';
import type { MinistryNameFormProps } from './ministry-name-form.types';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  toNameRefusal,
  validateMinistryName,
} from '@/features/core/ministries/ministry-name';
import type { NameRefusal } from '@/features/core/ministries/ministry-name.types';

/** One labelled name field; a failed save never discards the typed name. */
export function MinistryNameForm({
  id,
  initialName,
  onSave,
  renderActions,
  autoFocus,
}: MinistryNameFormProps) {
  const inputId = useId();
  const errorId = useId();
  const [name, setName] = useState(initialName);
  const [refusal, setRefusal] = useState<NameRefusal>({});
  const [pending, setPending] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Its button may only be aria-disabled, which still submits.
    if (pending) return;
    const nameError = validateMinistryName({ name });
    if (nameError) {
      setRefusal({ nameError });
      return;
    }
    setPending(true);
    try {
      await onSave({ name: name.trim() });
    } catch (error) {
      setRefusal(toNameRefusal({ error }));
    } finally {
      setPending(false);
    }
  };

  return (
    <form id={id} className="space-y-4" noValidate onSubmit={submit}>
      <div className="space-y-1">
        <Label htmlFor={inputId}>{m.ministries_name_label()}</Label>
        <Input
          id={inputId}
          value={name}
          maxLength={255}
          autoFocus={autoFocus}
          aria-invalid={refusal.nameError ? true : undefined}
          aria-describedby={refusal.nameError ? errorId : undefined}
          onChange={(event) => {
            setRefusal({});
            setName(event.target.value);
          }}
        />
        {refusal.nameError ? (
          <p id={errorId} className="text-destructive text-sm">
            {refusal.nameError}
          </p>
        ) : null}
      </div>
      {refusal.formError ? (
        <p className="text-destructive text-sm" role="alert">
          {refusal.formError}
        </p>
      ) : null}
      {renderActions?.({ pending, isChanged: name.trim() !== initialName })}
    </form>
  );
}

import { m } from '@church/i18n/messages';
import { type FormEvent, useState } from 'react';
import { IconInputField } from '@/components/icon-input-field';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import type {
  EditMinutesInput,
  MinistrySchedulingMinutesProps,
  MinutesDraft,
  MinutesRefusal,
} from '@/features/scheduling/components/ministry-scheduling-minutes.types';
import { useSaveMinistryMinutes } from '@/features/scheduling/hooks/use-ministry-scheduling';

/** The server's range for both minutes. */
const MAX_MINUTES = 240;
const WHOLE_NUMBER = /^\d+$/;

/** The typed text as whole minutes from 0 to 240, or undefined. */
function toMinutes(text: string): number | undefined {
  const trimmed = text.trim();
  if (!WHOLE_NUMBER.test(trimmed)) return undefined;
  const minutes = Number(trimmed);
  return minutes <= MAX_MINUTES ? minutes : undefined;
}

/**
 * Prep and Wrap-up time. Typing stages a draft that only Save sends, so the
 * switch never carries it; mounted only while serving or Stopping, so a stop
 * drops it.
 */
export function MinistrySchedulingMinutes({
  ministryId,
  prepMinutes,
  wrapUpMinutes,
  canChange,
}: MinistrySchedulingMinutesProps) {
  const save = useSaveMinistryMinutes({ ministryId });
  // Kept apart from the read, so an answer or a refetch never replaces what is typed.
  const [draft, setDraft] = useState<MinutesDraft | null>(null);
  const [refusal, setRefusal] = useState<MinutesRefusal>({});
  const saved: MinutesDraft = {
    prepMinutes: String(prepMinutes),
    wrapUpMinutes: String(wrapUpMinutes),
  };
  const shown = draft ?? saved;
  const isDirty =
    draft !== null &&
    (draft.prepMinutes !== saved.prepMinutes ||
      draft.wrapUpMinutes !== saved.wrapUpMinutes);

  const edit = ({ field, text }: EditMinutesInput) => {
    setRefusal((current) => ({ ...current, [field]: undefined }));
    setDraft({ ...shown, [field]: text });
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (save.isPending) return;
    const prep = toMinutes(shown.prepMinutes);
    const wrapUp = toMinutes(shown.wrapUpMinutes);
    if (prep === undefined || wrapUp === undefined) {
      const message = m.ministry_module_minutes_invalid({ max: MAX_MINUTES });
      setRefusal({
        prepMinutes: prep === undefined ? message : undefined,
        wrapUpMinutes: wrapUp === undefined ? message : undefined,
      });
      return;
    }
    save.mutate(
      { prepMinutes: prep, wrapUpMinutes: wrapUp },
      { onSuccess: () => setDraft(null) },
    );
  };

  const fieldProps = {
    inputMode: 'numeric',
    autoComplete: 'off',
    disabled: !canChange || save.isPending,
    className: 'max-md:h-11 max-md:text-sm',
  } as const;

  return (
    <form className="space-y-3" noValidate onSubmit={submit}>
      <div className="grid gap-4 md:grid-cols-2">
        <IconInputField
          {...fieldProps}
          label={m.ministry_module_prep_minutes_label()}
          hint={m.ministry_module_prep_minutes_hint()}
          error={refusal.prepMinutes}
          value={shown.prepMinutes}
          onChange={(event) =>
            edit({ field: 'prepMinutes', text: event.target.value })
          }
        />
        <IconInputField
          {...fieldProps}
          label={m.ministry_module_wrap_up_minutes_label()}
          hint={m.ministry_module_wrap_up_minutes_hint()}
          error={refusal.wrapUpMinutes}
          value={shown.wrapUpMinutes}
          onChange={(event) =>
            edit({ field: 'wrapUpMinutes', text: event.target.value })
          }
        />
      </div>
      {save.isError ? (
        <p role="alert" className="text-destructive text-sm">
          {m.ministry_module_volunteer_scheduling_save_failed()}
        </p>
      ) : null}
      {canChange ? (
        <Button
          type="submit"
          className="max-md:min-h-11"
          disabled={!isDirty || save.isPending}
        >
          {save.isPending ? <Spinner /> : null}
          {save.isPending
            ? m.ministry_settings_saving()
            : m.ministry_settings_save()}
        </Button>
      ) : null}
    </form>
  );
}

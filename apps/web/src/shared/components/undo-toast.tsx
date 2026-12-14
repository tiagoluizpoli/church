import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { millisecondsBetween, parseInstant } from '@lunalabs/time';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import type {
  ShowUndoToastInput,
  UndoToastNoticeProps,
} from './undo-toast.types';
import { pluralMessage } from '@/shared/utils/plural';
import { serverNow } from '@/shared/utils/server-clock';

const SECOND_MS = 1000;

function millisecondsLeft(endsAt: string): number {
  const end = parseInstant({ value: endsAt });
  return Math.max(0, millisecondsBetween({ start: serverNow(), end }));
}

/** Who gets a notice and in how many seconds, counted down from the server's window end. */
function UndoToastNotice({ recipients, endsAt }: UndoToastNoticeProps) {
  const [left, setLeft] = useState(() => millisecondsLeft(endsAt));

  useEffect(() => {
    const timer = setInterval(() => setLeft(millisecondsLeft(endsAt)), 250);
    return () => clearInterval(timer);
  }, [endsAt]);

  if (recipients.length === 0) return m.undo_toast_no_notice();
  const count = Math.ceil(left / SECOND_MS);
  const names = new Intl.ListFormat(getLocale(), {
    type: 'conjunction',
  }).format(recipients);
  return recipients.length === 1
    ? pluralMessage({
        count,
        one: () => m.undo_toast_notice_person_one({ names }),
        other: () => m.undo_toast_notice_person_other({ names, count }),
      })
    : pluralMessage({
        count,
        one: () => m.undo_toast_notice_people_one({ names }),
        other: () => m.undo_toast_notice_people_other({ names, count }),
      });
}

/**
 * The shared undo toast (UI: Desfazer) for an action answered with an undo
 * window: it says what changed and who gets a notice in how many seconds,
 * offers "Desfazer" and lasts exactly until the server's window end.
 */
export function showUndoToast({
  message,
  recipients,
  endsAt,
  onUndo,
}: ShowUndoToastInput) {
  const left = millisecondsLeft(endsAt);
  const id = toast.success(message, {
    description: <UndoToastNotice recipients={recipients} endsAt={endsAt} />,
    duration: left,
    action: { label: m.undo_toast_action(), onClick: onUndo },
  });
  // Sonner pauses its own timer on hover or a hidden tab; the window does not,
  // so "Desfazer" never outlives it.
  setTimeout(() => toast.dismiss(id), left);
  return id;
}

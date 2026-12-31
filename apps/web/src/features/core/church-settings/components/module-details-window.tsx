import { m } from '@church/i18n/messages';
import { Receipt, TriangleAlert } from 'lucide-react';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Alert, AlertDescription } from '@/components/ui/alert';
import type { ModuleDetailsWindowProps } from '@/features/core/church-settings/components/module-details-window.types';
import { ResultName } from '@/features/core/church-settings/components/module-results';
import {
  nextSizePrice,
  offDataText,
  waitingText,
} from '@/features/core/church-settings/components/module-state-meaning';
import { MODULE_TEXTS } from '@/features/core/church-settings/components/module-texts';
import { ToneChip } from '@/shared/components/tone-chip';
import { useTimezone } from '@/shared/hooks/use-timezone';

/** What the eye of a Module's cell opens: its state in full and what it gives. */
export function ModuleDetailsWindow({
  isOpen,
  onClose,
  item,
  memberRange,
  payment,
  lastDayOn,
  cannotTurnOn,
  seesBills,
}: ModuleDetailsWindowProps) {
  const { module, isOn, locked, turningOff, dataRetention } = item;
  const texts = MODULE_TEXTS[module];
  const { churchTimezone } = useTimezone();
  const nextSize = turningOff ? null : nextSizePrice({ ...item, memberRange });
  const waiting = waitingText({
    item,
    texts,
    lastDayOn,
    timeZone: churchTimezone,
  });
  const offText = isOn
    ? null
    : offDataText({ texts, dataRetention, cannotTurnOn });
  const isDeletionComing =
    Boolean(dataRetention?.toldDeletionOn) && !dataRetention?.deletedOn;

  return (
    <ResponsiveFormSurface
      open={isOpen}
      medium
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={texts.name()}
      description={texts.description()}
      data-testid="module-details-window"
    >
      <div className="space-y-5 text-pretty text-sm">
        <div className="surface-subtle flex items-center gap-3 p-4">
          <ToneChip icon={Receipt} tone="time" />
          <div className="space-y-1">
            <p className="tabular-nums">
              <span className="font-semibold">
                {payment?.today ?? m.church_modules_no_price()}
              </span>
              {/* A turn-off's day is in the sentence below. */}
              {payment?.later && !turningOff ? `, ${payment.later}` : null}
            </p>
            {nextSize ? (
              <p className="text-muted-foreground tabular-nums">{nextSize}</p>
            ) : null}
          </div>
        </div>
        {waiting ? <p>{waiting}</p> : null}
        {isOn && locked && !lastDayOn ? (
          <p>
            {seesBills
              ? m.church_modules_locked_note_bills()
              : m.church_modules_locked_note()}
          </p>
        ) : null}
        {offText && isDeletionComing ? (
          <Alert
            role="status"
            className="border-amber-500/30 bg-amber-500/8 text-amber-800 dark:text-amber-200"
          >
            <TriangleAlert aria-hidden />
            <AlertDescription className="text-amber-800/90 text-sm dark:text-amber-200/90">
              {offText}
            </AlertDescription>
          </Alert>
        ) : offText ? (
          <p>{offText}</p>
        ) : null}
        <ul className="grid gap-x-6 gap-y-4 md:grid-cols-3">
          {texts.results.map((result) => (
            <li key={result.to} className="flex gap-3">
              <ToneChip icon={result.icon} tone={result.tone} />
              <div className="space-y-0.5">
                <p>
                  <ResultName
                    isOn={isOn}
                    result={result}
                    className="max-md:inline-flex max-md:min-h-11 max-md:items-center"
                  />
                </p>
                <p className="text-muted-foreground">{result.text()}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </ResponsiveFormSurface>
  );
}

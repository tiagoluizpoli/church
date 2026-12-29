import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { TriangleAlert } from 'lucide-react';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Alert, AlertDescription } from '@/components/ui/alert';
import type { ModuleDetailsWindowProps } from '@/features/core/church-settings/components/module-details-window.types';
import {
  nextSizePrice,
  offDataText,
} from '@/features/core/church-settings/components/module-state-meaning';
import { MODULE_TEXTS } from '@/features/core/church-settings/components/module-texts';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { formatInstantOf } from '@/shared/utils/church-time';

/** What the eye of a Module's cell opens: its state in full and what it gives. */
export function ModuleDetailsWindow({
  isOpen,
  onClose,
  item,
  memberRange,
  payment,
  turnsOffOn,
  cannotTurnOn,
  seesBills,
}: ModuleDetailsWindowProps) {
  const { module, isOn, locked, turningOff, dataRetention } = item;
  const texts = MODULE_TEXTS[module];
  const { access } = useCallerCapabilities();
  const { churchTimezone } = useTimezone();
  const nextSize = turningOff ? null : nextSizePrice({ ...item, memberRange });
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
      title={<span className="font-semibold text-base">{texts.name()}</span>}
      description={texts.description()}
      data-testid="module-details-window"
    >
      <div className="space-y-5 text-pretty text-sm max-md:pt-4">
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
        {turningOff ? (
          <p>
            {turnsOffOn
              ? (locked
                  ? m.church_modules_month_end_waiting_locked
                  : m.church_modules_month_end_waiting)({ date: turnsOffOn })
              : (turningOff.kind === 'automatic'
                  ? texts.automaticWaiting
                  : texts.waiting)({
                  time: formatInstantOf({
                    value: turningOff.latestAt,
                    timeZone: churchTimezone,
                  }),
                })}
          </p>
        ) : null}
        {isOn && locked && !turnsOffOn ? (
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
        <ul className="grid gap-x-8 gap-y-3 md:grid-cols-3">
          {texts.results.map(({ screen, to, permission, text }) => (
            <li key={to} className="space-y-1">
              <p className="font-medium">
                {/* An off Module has no screens to open, and only who has one in the menu gets the way in. */}
                {isOn && access.heldAnywhere({ permission }) !== null ? (
                  <Link
                    to={to}
                    className="text-primary underline underline-offset-4 max-md:inline-flex max-md:min-h-11 max-md:items-center"
                  >
                    {screen()}
                  </Link>
                ) : (
                  screen()
                )}
              </p>
              <p className="text-muted-foreground">{text()}</p>
            </li>
          ))}
        </ul>
      </div>
    </ResponsiveFormSurface>
  );
}

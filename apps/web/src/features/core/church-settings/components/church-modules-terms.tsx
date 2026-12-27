import { m } from '@church/i18n/messages';
import { formatCalendarDay, parseInstant, today } from '@lunalabs/time';
import { Link } from '@tanstack/react-router';
import { CalendarClock, FileText } from 'lucide-react';
import { useId } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import type {
  AnnouncedTermsLineProps,
  TermsAlertProps,
  TermsLinkProps,
} from '@/features/core/church-settings/components/church-modules-terms.types';
import { useTimezone } from '@/shared/hooks/use-timezone';

/** The Terms page, in a tab of its own: a draft here is kept. */
export function TermsLink({ version }: TermsLinkProps) {
  return (
    <Link
      to="/terms/$version"
      params={{ version }}
      target="_blank"
      rel="noopener noreferrer"
      className="font-medium text-primary underline underline-offset-4 max-md:py-4"
    >
      {m.church_modules_terms_read()}
      <span className="sr-only"> {m.home_opens_new_tab()}</span>
    </Link>
  );
}

/** Stays while the Terms in effect aren't accepted: no paid Module turns on. */
export function TermsAlert({
  terms: { version, mayAccept },
  hasModuleOn,
  ownerNeededId,
}: TermsAlertProps) {
  const titleId = useId();
  return (
    <Alert role="status" aria-labelledby={titleId}>
      <FileText aria-hidden />
      <AlertTitle id={titleId} className="text-sm">
        {m.church_modules_terms_alert_title()}
      </AlertTitle>
      <AlertDescription className="space-y-1 text-sm">
        <p>
          {mayAccept ? (
            m.church_modules_terms_alert_owner({ version })
          ) : (
            <span id={ownerNeededId}>
              {m.church_modules_terms_owner_needed()}
            </span>
          )}
          {hasModuleOn ? ` ${m.church_modules_terms_kept()}` : null}
        </p>
        <TermsLink version={version} />
      </AlertDescription>
    </Alert>
  );
}

/** While a newer version is announced: the day it takes effect, and its text. */
export function AnnouncedTermsLine({
  announced: { version, effectiveFrom },
}: AnnouncedTermsLineProps) {
  const { churchTimezone } = useTimezone();
  const date = formatCalendarDay({
    day: today({
      instant: parseInstant({ value: effectiveFrom }),
      timeZone: churchTimezone,
    }),
  });
  return (
    <p className="flex items-start gap-2 text-sm">
      <CalendarClock
        aria-hidden
        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
      />
      <span>
        {m.church_modules_terms_announced({ version, date })}{' '}
        <TermsLink version={version} />
      </span>
    </p>
  );
}

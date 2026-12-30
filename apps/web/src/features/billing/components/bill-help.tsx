import { appConfig } from '@church/app-config';
import { m } from '@church/i18n/messages';
import { billMonth } from './bill-text';
import type { BillHelpProps } from './bills.types';

/** Who to write to when a Bill looks wrong; nothing while no address is set. */
export function BillHelp({ month }: BillHelpProps) {
  const { supportEmail } = appConfig;
  if (!supportEmail) return null;
  const subject = m.billing_bill_title({ month: billMonth(month) });
  return (
    <p className="text-pretty text-muted-foreground text-sm">
      {m.billing_bill_wrong()}{' '}
      <a
        href={`mailto:${supportEmail}?subject=${encodeURIComponent(subject)}`}
        className="break-words text-primary underline underline-offset-4"
      >
        {supportEmail}
      </a>
    </p>
  );
}

import { m } from '@church/i18n/messages';
import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { copyCode } from './copy-code';
import type { CopyCodeProps } from './copy-code.types';
import { Button } from '@/components/ui/button';

/** How long the button reads "Copiado" before it offers to copy again. */
const COPIED_MS = 3_000;

/** A payment code, readable to select by hand, over the button that copies it. */
export function PaymentCode({
  title,
  code,
  label,
  copied,
  testId,
  children,
}: CopyCodeProps) {
  /** Copies since the button last offered it: each one starts the wait again. */
  const [copies, setCopies] = useState(0);
  useEffect(() => {
    if (copies === 0) return;
    const timer = setTimeout(() => setCopies(0), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copies]);

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <p className="text-muted-foreground text-sm">{title}</p>
        <p
          className="radius-control break-all bg-muted px-3 py-2 font-mono text-sm"
          data-testid={testId}
        >
          {code}
        </p>
      </div>
      <div className="flex flex-col gap-2 md:flex-row">
        <Button
          type="button"
          className="min-h-11 md:min-h-0 md:flex-1"
          onClick={async () => {
            if (await copyCode({ code, copied })) setCopies((made) => made + 1);
          }}
        >
          {copies === 0 ? <Copy aria-hidden /> : <Check aria-hidden />}
          {copies === 0 ? label : m.billing_pay_copied_short()}
        </Button>
        {children}
      </div>
    </div>
  );
}

import { m } from '@church/i18n/messages';
import { copyCode } from './copy-code';
import type { PixSectionProps } from './pix-automatic.types';
import { Button } from '@/components/ui/button';

/**
 * Pix copia e cola with its QR code, as Pagar agora and Pagar e ativar show it.
 * On a phone the code comes first: nobody scans the screen they hold.
 */
export function PixSection({ pix }: PixSectionProps) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="font-semibold text-base">{m.billing_pay_pix_title()}</h3>
      <img
        src={`data:image/png;base64,${pix.qrImagePngBase64}`}
        alt={m.billing_pay_pix_qr()}
        className="size-40 rounded-md bg-white p-2 max-md:order-last"
      />
      <Button
        type="button"
        className="min-h-11 w-full md:min-h-0"
        onClick={() =>
          void copyCode({
            code: pix.copyPaste,
            copied: m.billing_pay_pix_copied(),
          })
        }
      >
        {m.billing_pay_pix_copy()}
      </Button>
      <div className="space-y-1">
        <p className="text-muted-foreground text-sm">
          {m.billing_pay_pix_code()}
        </p>
        <p className="break-all font-mono text-sm" data-testid="pix-code">
          {pix.copyPaste}
        </p>
      </div>
    </section>
  );
}

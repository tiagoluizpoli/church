import { m } from '@church/i18n/messages';
import { PaymentCode } from './payment-code';
import type { PixSectionProps } from './pix-automatic.types';

/**
 * Pix copia e cola with its QR code, as Pagar agora and Pagar e ativar show it.
 * On a phone the code comes first: nobody scans the screen they hold.
 */
export function PixSection({ pix, note }: PixSectionProps) {
  return (
    <div className="surface-subtle grid items-center gap-4 p-4 md:min-h-61 md:grid-cols-[auto_minmax(0,1fr)] md:gap-6">
      <img
        src={`data:image/png;base64,${pix.qrImagePngBase64}`}
        alt={m.billing_pay_pix_qr()}
        className="radius-control mx-auto size-52 bg-white p-3 max-md:order-last"
      />
      <div className="space-y-4">
        {note ? <p className="text-pretty text-sm">{note}</p> : null}
        <PaymentCode
          title={m.billing_pay_pix_code()}
          code={pix.copyPaste}
          label={m.billing_pay_pix_copy()}
          copied={m.billing_pay_pix_copied()}
          testId="pix-code"
        />
      </div>
    </div>
  );
}

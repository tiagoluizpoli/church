import { m } from '@church/i18n/messages';
import {
  Barcode,
  CreditCard,
  Download,
  ExternalLink,
  QrCode,
} from 'lucide-react';
import { billDay } from './bill-text';
import type {
  BoletoWayProps,
  CardWayProps,
  PayWaysProps,
} from './pay-ways.types';
import { PaymentCode } from './payment-code';
import { PAYMENT_SITE } from './payment-site';
import { PixSection } from './pix-section';
import { buttonVariants } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

/** As tall as the QR code's, so choosing another way moves nothing on a desktop. */
const WAY =
  'surface-subtle flex flex-col justify-center gap-4 p-4 text-sm md:min-h-61';
const TRIGGER = 'h-auto min-h-11 gap-2 text-sm md:min-h-8';
const PANEL =
  'motion-safe:fade-in text-sm motion-safe:animate-in motion-safe:duration-200';

function BoletoWay({ boleto: { line, pdfUrl }, lockOn }: BoletoWayProps) {
  return (
    <div className={WAY}>
      <div className="space-y-1">
        <p className="text-pretty">{m.billing_pay_boleto_clearing()}</p>
        {lockOn ? (
          <p className="text-pretty font-semibold">
            {m.billing_pay_boleto_lock({ date: billDay(lockOn) })}
          </p>
        ) : null}
      </div>
      <PaymentCode
        title={m.billing_pay_boleto_line()}
        code={line}
        label={m.billing_pay_boleto_copy()}
        copied={m.billing_pay_boleto_copied()}
        testId="boleto-line"
      >
        {pdfUrl ? (
          <a
            href={pdfUrl}
            // Named where the browser may; the provider's own link opens the PDF.
            download="boleto.pdf"
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({
              variant: 'outline',
              className: 'min-h-11 text-sm md:min-h-0 md:flex-1 md:text-xs',
            })}
          >
            <Download aria-hidden /> {m.billing_pay_boleto_download()}
          </a>
        ) : null}
      </PaymentCode>
    </div>
  );
}

function CardWay({ pageUrl, provider }: CardWayProps) {
  const site = PAYMENT_SITE[provider]?.();
  return (
    <div className={WAY}>
      <p className="text-pretty">
        {site ? m.billing_pay_card_how_at({ site }) : m.billing_pay_card_how()}
      </p>
      <a
        href={pageUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={buttonVariants({
          className: 'min-h-11 text-sm md:min-h-0 md:text-xs',
        })}
      >
        <ExternalLink aria-hidden />
        <span>
          {site ? m.billing_pay_card_at({ site }) : m.billing_pay_card()}{' '}
          <span className="sr-only">{m.billing_pay_card_new_tab()}</span>
        </span>
      </a>
    </div>
  );
}

/** One way to pay at a time, Pix first. A way the provider gives nothing for isn't offered. */
export function PayWays({ payment, lockOn }: PayWaysProps) {
  const { pix, boleto, cardPageUrl, provider } = payment;
  const pixWay = <PixSection pix={pix} note={m.billing_pay_pix_how()} />;
  if (!boleto && !cardPageUrl) return pixWay;
  return (
    <Tabs defaultValue="pix" className="gap-3">
      <TabsList
        aria-label={m.billing_method_title()}
        className="w-full group-data-horizontal/tabs:h-auto"
      >
        <TabsTrigger value="pix" className={TRIGGER}>
          <QrCode aria-hidden /> {m.billing_pay_pix_title()}
        </TabsTrigger>
        {boleto ? (
          <TabsTrigger value="boleto" className={TRIGGER}>
            <Barcode aria-hidden /> {m.billing_pay_boleto_title()}
          </TabsTrigger>
        ) : null}
        {cardPageUrl ? (
          <TabsTrigger value="card" className={TRIGGER}>
            <CreditCard aria-hidden /> {m.billing_pay_card_title()}
          </TabsTrigger>
        ) : null}
      </TabsList>
      <TabsContent value="pix" className={PANEL}>
        {pixWay}
      </TabsContent>
      {boleto ? (
        <TabsContent value="boleto" className={PANEL}>
          <BoletoWay boleto={boleto} lockOn={lockOn} />
        </TabsContent>
      ) : null}
      {cardPageUrl ? (
        <TabsContent value="card" className={PANEL}>
          <CardWay pageUrl={cardPageUrl} provider={provider} />
        </TabsContent>
      ) : null}
    </Tabs>
  );
}

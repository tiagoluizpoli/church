import { m } from '@church/i18n/messages';
import { billDay } from './bill-text';
import type { NextChargeInput } from './bills.types';
import { formatCentavos } from '@/shared/billing/format-centavos';
import { formatListPrice } from '@/shared/billing/format-list-price';

/** With nothing due: the next Bill's day and amount, or the day and price charging starts; null when neither comes. */
export function nextChargeText({
  issuedOn,
  totalCentavos,
  notes,
  listPrices,
  memberRange,
}: NextChargeInput): string | null {
  if (totalCentavos > 0) {
    return m.billing_current_next({
      issued: billDay(issuedOn),
      amount: formatCentavos({ centavos: totalCentavos }),
    });
  }
  const starts = notes.flatMap((note) => ('locked' in note ? [] : [note]));
  // list-order: finds the earliest day of a note or two; no list is shown from it.
  const [firstBillOn] = starts.map((note) => note.firstBillOn).sort();
  if (!firstBillOn) return null;
  const bill = billDay(firstBillOn);
  const prices = starts
    .filter((note) => note.firstBillOn === firstBillOn)
    .map(({ module }) => {
      const listed = listPrices.find((item) => item.module === module);
      const own = listed?.rangePrices.find(
        ({ from }) => from === memberRange.from,
      );
      return own?.priceReais ?? null;
    });
  // With any price missing the sum would be a wrong number.
  if (prices.includes(null)) return m.billing_current_first_no_price({ bill });
  const priceReais = prices.reduce<number>(
    (sum, price) => sum + (price ?? 0),
    0,
  );
  return m.billing_current_first({
    bill,
    price: m.church_modules_price_per_month({
      price: formatListPrice({ priceReais }),
    }),
  });
}

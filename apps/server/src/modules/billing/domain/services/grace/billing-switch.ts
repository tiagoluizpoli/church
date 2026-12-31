import { instantSchema } from '@lunalabs/time';
import { z } from 'zod';
import type {
  BillingSwitch,
  ParseBillingSwitchInput,
} from './billing-switch.types';

const billingSwitchSchema = z.union([
  z.literal('off'),
  z.object({ onSince: instantSchema }),
]);

/** What the server recorded when it started; unset or unreadable is never off. */
export function parseBillingSwitch({
  stored,
}: ParseBillingSwitchInput): BillingSwitch {
  const { data } = billingSwitchSchema.safeParse(stored);
  if (data === undefined) return { isOff: false, backOnAt: null };
  return data === 'off'
    ? { isOff: true, backOnAt: null }
    : { isOff: false, backOnAt: data.onSince };
}

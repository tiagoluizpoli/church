import { m } from '@church/i18n/messages';
import { toast } from 'sonner';
import type { CopyCodeInput } from './copy-code.types';

/** Copies a payment code and says so, or that the person must copy it by hand. True once copied. */
export async function copyCode({
  code,
  copied,
}: CopyCodeInput): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(code);
    toast.success(copied);
    return true;
  } catch {
    // A non-secure origin (http:// on a phone) or a denied permission.
    toast.error(m.billing_pay_copy_failed());
    return false;
  }
}

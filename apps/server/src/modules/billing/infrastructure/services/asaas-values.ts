import {
  type CalendarDay,
  isCalendarDay,
  parseCalendarDay,
} from '@lunalabs/time';
import type { AsaasDateInput } from './asaas-values.types';

/** Asaas's largest page (https://docs.asaas.com/reference/listar-cobrancas). */
export const ASAAS_LARGEST_PAGE = 100;

export function asaasDayOf({ value }: AsaasDateInput): CalendarDay {
  const day = value.slice(0, 10);
  if (!isCalendarDay({ value: day })) {
    throw new Error(`Asaas wrote a day the adapter does not read: "${value}".`);
  }
  return parseCalendarDay({ value: day });
}

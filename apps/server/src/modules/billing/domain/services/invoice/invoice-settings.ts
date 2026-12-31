import { isCalendarDay, parseCalendarDay } from '@lunalabs/time';
import { z } from 'zod';
import type {
  InvoiceSettings,
  InvoiceStartDate,
  InvoiceTaxValuesRead,
  ReadInvoiceSettingsInput,
  StoredInvoiceSettingInput,
} from './invoice-settings.types';

const START_DATE_SETTING = 'billing_invoices_from';
const TAX_VALUES_SETTING = 'billing_invoice_tax_values';

const MISSING = 'is missing';
const UNKNOWN = 'is not a known value';
const HIGHEST_RATE = 100;

/** Zod's own messages may repeat a value, so every check words its own. */
const orMissing = (why: string) => ({
  error: ({ input }: z.core.$ZodRawIssue) =>
    input === undefined ? MISSING : why,
});

const text = z
  .string(orMissing('must be a text that is not blank'))
  .refine((value) => value.trim() !== '', 'must be a text that is not blank');

const RATE_WHY = `must be a percentage from 0 to ${HIGHEST_RATE}`;
const rateOr = (why: string) =>
  z.number(orMissing(why)).min(0, why).max(HIGHEST_RATE, why);
const optionalRate = rateOr(`${RATE_WHY}, or null to leave it out`).nullable();

const retainIss = z.literal(false, {
  error: ({ input }) => {
    if (input === undefined) return MISSING;
    return input === true
      ? 'must be false: an invoice saying ISS was withheld on a Bill paid in full would be wrong'
      : 'must be false';
  },
});

const objectError = orMissing('must be an object');

const taxValuesSchema = z.strictObject(
  {
    serviceCode: text,
    serviceName: text,
    retainIss,
    issRate: rateOr(RATE_WHY),
    otherRates: z.strictObject(
      {
        pis: optionalRate,
        cofins: optionalRate,
        csll: optionalRate,
        inss: optionalRate,
        ir: optionalRate,
      },
      objectError,
    ),
    optionalCodes: z
      .strictObject(
        {
          nbsCode: text.optional(),
          taxSituationCode: text.optional(),
          taxClassificationCode: text.optional(),
          operationIndicatorCode: text.optional(),
          federalServiceTaxCode: text.optional(),
        },
        objectError,
      )
      .default({}),
  },
  objectError,
);

function readTaxValues({
  stored,
}: StoredInvoiceSettingInput): InvoiceTaxValuesRead {
  const parsed = taxValuesSchema.safeParse(stored);
  if (parsed.success) return { taxValues: parsed.data, taxValueProblems: [] };
  const taxValueProblems = parsed.error.issues.flatMap((issue) => {
    if (issue.code === 'unrecognized_keys') {
      return issue.keys.map((key) => ({
        setting: [...issue.path, key].join('.'),
        why: UNKNOWN,
      }));
    }
    const setting = issue.path.join('.') || TAX_VALUES_SETTING;
    return [{ setting, why: issue.message }];
  });
  return { taxValues: null, taxValueProblems };
}

function readStartDate({
  stored,
}: StoredInvoiceSettingInput): InvoiceStartDate {
  if (stored === undefined) return { opensOn: null, startDateProblem: null };
  if (typeof stored === 'string' && isCalendarDay({ value: stored })) {
    const opensOn = parseCalendarDay({ value: stored });
    return { opensOn, startDateProblem: null };
  }
  return {
    opensOn: null,
    startDateProblem: {
      setting: START_DATE_SETTING,
      why: 'must be a day, yyyy-MM-dd',
    },
  };
}

/**
 * Whether Service Invoices are on (spec #1553, section 2): a provider, a start
 * date and complete tax values. A missing start date only means off; a
 * malformed one, and every missing or wrong tax value, is named. No value has
 * a default: they are the accountant's.
 */
export function readInvoiceSettings({
  provider,
  storedOpensOn,
  storedTaxValues,
}: ReadInvoiceSettingsInput): InvoiceSettings {
  const { opensOn, startDateProblem } = readStartDate({
    stored: storedOpensOn,
  });
  const { taxValues, taxValueProblems } = readTaxValues({
    stored: storedTaxValues,
  });
  if (provider && opensOn && taxValues) {
    return {
      isOn: true,
      provider,
      opensOn,
      taxValues,
      startDateProblem: null,
      taxValueProblems,
    };
  }
  return {
    isOn: false,
    provider,
    opensOn,
    taxValues,
    startDateProblem,
    taxValueProblems,
  };
}

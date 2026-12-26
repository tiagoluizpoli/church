// biome-ignore-all lint/style/useNamingConvention: Sentry event fields are snake_case on the wire

import { z } from 'zod';
import type {
  AllowedHeadersInput,
  IsAllowedTagInput,
  RedactUrlInput,
  ScrubEventInput,
} from '../../domain/contracts/infrastructure/privacy';
import type { ScrubbedEvent } from './privacy.types';
import type { ReportedRequest } from '@/shared/domain/contracts/infrastructure/error-reporter';

/**
 * The one server privacy module (ADR 0014). Framework-free so log shipping and
 * error-report scrubbing share the same URL and header rules.
 */

const MASK = ':redacted';

// Every route with a secret in its path. A new such route must be added here.
// - Better Auth: GET /api/auth/reset-password/:token (password-reset callback)
// - Redemption: /redemption/{church,ministry,transfer}/:invitationId, the
//   emailed invitation link's bearer id (and its /accept, /redeem, ... children)
// - Web pages /invitations/{church,ministry}/:invitationId, the same bearer id
//   in the page URL a browser crash report carries
const TOKEN_SEGMENTS: readonly RegExp[] = [
  /(\/reset-password\/)[^/]+/,
  /(\/redemption\/(?:church|ministry|transfer)\/)[^/]+/,
  /(\/invitations\/(?:church|ministry)\/)[^/]+/,
];

// Headers carry no identity beyond these; cookie, authorization and referer
// (which can hold a query string) are never allowed.
const ALLOWED_HEADERS: ReadonlySet<string> = new Set([
  'accept',
  'content-length',
  'content-type',
  'host',
  'origin',
  'user-agent',
  'x-request-id',
]);

/** The route path only: no query string or fragment, token segments masked. */
export function redactUrl({ url }: RedactUrlInput): string {
  const path = url.split(/[?#]/, 1)[0] ?? '';
  return TOKEN_SEGMENTS.reduce(
    (result, pattern) => result.replace(pattern, `$1${MASK}`),
    path,
  );
}

/** Only allowlisted headers. */
export function allowedHeaders({
  headers,
}: AllowedHeadersInput): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(headers).filter(([name]) =>
      ALLOWED_HEADERS.has(name.toLowerCase()),
    ),
  );
}

/** pino `req` serializer: method, masked path, allowlisted headers. No IP, no body. */
export function serializeRequest(request: ReportedRequest) {
  return {
    method: request.method,
    url: redactUrl({ url: request.url }),
    headers: allowedHeaders({ headers: request.headers }),
  };
}

const STACK_FRAME = /^\s+at /;

/**
 * pino `err` serializer: the error's type, code and stack frames. The message
 * (and the stack's first line, which repeats it) may quote an email, so it is
 * never logged, as error reports never send it.
 */
export function serializeError(error: unknown) {
  if (!(error instanceof Error)) return { type: typeof error };
  const code = 'code' in error ? error.code : undefined;
  const frames = (error.stack ?? '')
    .split('\n')
    .filter((line) => STACK_FRAME.test(line))
    .join('\n');
  return {
    type: error.name,
    ...(typeof code === 'string' && { code }),
    ...(frames && { stack: frames }),
  };
}

// Report tags carry ids and deployment facts only.
const ALLOWED_TAGS: ReadonlySet<string> = new Set([
  'environment',
  'revision',
  'trace_id',
  'church_id',
  'outbox_message_id',
  'outbox_kind',
  'timed_job',
  'timed_job_error',
]);

/** A provider's charge id: the fake's UUID, or Asaas's `pay_` and letters and digits. */
const CHARGE_REFERENCE = z.union([
  z.uuid(),
  z.string().regex(/^pay_[A-Za-z0-9]{1,40}$/),
]);

// Billing's tags name a Bill for the Platform Operator: each is kept only in
// its form, so no payer's data can pass under its name (ADR 0014).
const CHECKED_TAGS: ReadonlyMap<string, z.ZodType> = new Map<string, z.ZodType>(
  [
    ['billing_bill', z.uuid()],
    ['billing_charge', CHARGE_REFERENCE],
    ['billing_bill_month', z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-01$/)],
    [
      'billing_anomaly',
      z.enum([
        'paid-twice',
        'forgiven-bill-payment',
        'church-gone',
        'other-customer',
        'other-amount',
      ]),
    ],
  ],
);

function isAllowedTag({ name, value }: IsAllowedTagInput): boolean {
  if (ALLOWED_TAGS.has(name)) return true;
  return CHECKED_TAGS.get(name)?.safeParse(value).success ?? false;
}

const INVOICE_REPORT_KIND = z.enum([
  'refused',
  'late',
  'valid-on-unpaid-bill',
  'two-live',
  'unknown',
]);

/** Our reference at the invoice provider: a fixed prefix and a UUID of ours. */
const INVOICE_REFERENCE = z
  .string()
  .regex(/^church-nfse-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);

const MOST_NAMED = 100;

/** The ids in their form, at most `MOST_NAMED`; any other value is dropped. */
const namedIds = (id: z.ZodType<string>) =>
  z
    .array(z.unknown())
    .transform((values) =>
      values.filter((value) => id.safeParse(value).success),
    )
    .transform((values) => values.slice(0, MOST_NAMED))
    .optional();

// What only our own reports may add: Billing's invoice report names Bills by
// id for the Platform Operator, and its fingerprint makes each run's report an
// issue of its own. In any other form, each is dropped (ADR 0014).
export const serverReportSchema = z.object({
  contexts: z
    .object({
      billing_invoices: z
        .object({
          kind: INVOICE_REPORT_KIND,
          total: z.int().nonnegative(),
          bills: namedIds(z.uuid()),
          references: namedIds(INVOICE_REFERENCE),
        })
        .optional()
        .catch(undefined),
    })
    .optional()
    .catch(undefined),
  fingerprint: z
    .tuple([
      z.literal('billing-invoices'),
      INVOICE_REPORT_KIND,
      z.iso.datetime(),
    ])
    .optional()
    .catch(undefined),
});

// Zod drops unknown keys, so each schema is the allowlist: the exception
// value, message, breadcrumbs, extra, frame vars, user email/IP/name, request
// body, cookies and query string never pass.
// Browser frame paths are asset URLs; their query string is dropped.
const framePath = z
  .string()
  .transform((url) => redactUrl({ url }))
  .optional();

const frameSchema = z.object({
  filename: framePath,
  abs_path: framePath,
  module: z.string().optional(),
  function: z.string().optional(),
  lineno: z.number().optional(),
  colno: z.number().optional(),
  in_app: z.boolean().optional(),
});

export const reportEventSchema = z.object({
  event_id: z.string().optional(),
  timestamp: z.number().optional(),
  level: z.string().optional(),
  platform: z.string().optional(),
  environment: z.string().optional(),
  release: z.string().optional(),
  tags: z.record(z.string(), z.unknown()).optional(),
  user: z.object({ id: z.string().optional() }).optional(),
  request: z
    .object({
      method: z.string().optional(),
      url: z.string().optional(),
      headers: z.record(z.string(), z.unknown()).optional(),
    })
    .optional(),
  exception: z
    .object({
      values: z.array(
        z.object({
          type: z.string().optional(),
          mechanism: z
            .object({ type: z.string(), handled: z.boolean().optional() })
            .optional(),
          stacktrace: z.object({ frames: z.array(frameSchema) }).optional(),
        }),
      ),
    })
    .optional(),
  contexts: z
    .object({
      trace: z
        .object({ trace_id: z.string(), span_id: z.string().optional() })
        .optional(),
    })
    .optional(),
});

/**
 * An error-tracker event reduced to ids, error type and stack (ADR 0014), or
 * null when it isn't a well-formed event. Server reports and forwarded
 * browser reports both pass through here; a browser's keeps nothing of
 * `serverReportSchema`.
 */
export function scrubEvent({
  event,
  isFromServer = false,
}: ScrubEventInput): ScrubbedEvent | null {
  const parsed = reportEventSchema.safeParse(event);
  if (!parsed.success) return null;
  const { tags, request, ...rest } = parsed.data;
  const ours = isFromServer ? serverReportSchema.parse(event) : {};
  const invoices = ours.contexts?.billing_invoices;
  return {
    ...rest,
    ...(invoices && {
      contexts: { ...rest.contexts, billing_invoices: invoices },
    }),
    ...(ours.fingerprint && { fingerprint: ours.fingerprint }),
    ...(tags && {
      tags: Object.fromEntries(
        Object.entries(tags).filter(([name, value]) =>
          isAllowedTag({ name, value }),
        ),
      ),
    }),
    ...(request && {
      request: {
        ...(request.method && { method: request.method }),
        ...(request.url && { url: redactUrl({ url: request.url }) }),
        ...(request.headers && {
          headers: allowedHeaders({ headers: request.headers }),
        }),
      },
    }),
  };
}

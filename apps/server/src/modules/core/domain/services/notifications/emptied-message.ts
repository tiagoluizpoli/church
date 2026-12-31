import type {
  EmptiedPayloadInput,
  FailureKindInput,
  KeptStringsInput,
} from './emptied-message.types';

/** What the message was and which invitation it was about; `notice` is a billing email's own kind. */
const KEPT_KEYS = [
  'kind',
  'notice',
  'ministryInvitationId',
  'churchInvitationId',
];

/** Ids only: a billing email's `to` is an address, and goes. */
const KEPT_RECIPIENT_KEYS = ['userId', 'churchId'];

/**
 * The message data a query still reads on a failed row: the invitation's
 * delivery, `retention-status` (module, queuedAt) and the Grace Period
 * (billId, attemptedOn, appliedAt). A new such read adds its key here.
 */
const KEPT_DATA_KEYS = [
  'ministryInvitationId',
  'module',
  'queuedAt',
  'billId',
  'attemptedOn',
  'appliedAt',
];

/** The app's own sentences: none holds an address, a name or a server's text. */
const OWN_REASONS: ReadonlySet<string> = new Set([
  'EMAIL_SEND_FAILED',
  'Processing lease expired too many times',
  'Email idempotency retention elapsed since the first attempt',
  'Invitation is no longer pending',
  'Invitation inviter could not be resolved',
  'Unreadable billing email',
  'Superseded by the Church offer T1 after an admin upgrade',
]);

/** Our sentences that quote a kind's name. */
const OWN_REASON_OF_KIND =
  /^(?:Unregistered outbox message kind|Unregistered notification kind|Invalid data for notification kind) "[a-z_.-]+"$/;

/** The drainer stores an unexpected error's class name alone. */
const ERROR_NAME = /^(?:[A-Z][A-Za-z]*)?Error$/;

/** A Notification's failure is `<channel>: <reason>`, one per failed channel. */
const BETWEEN_CHANNELS = /; (?=(?:email|inbox): )/;
const CHANNEL = /^(?:email|inbox): /;

const REFUSED_RECIPIENT =
  /^SMTP rejected recipients|all recipients were rejected/;

/** A mail server's reply code after a colon (`550 5.1.1`), or a network error's code. */
const FAILURE_CODE =
  /(?<=: )[45]\d{2}(?:[ -][45]\.\d{1,3}\.\d{1,3})?(?=[ -])|\b(?:ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|EPIPE)\b/;

function keptStrings({ value, keys }: KeptStringsInput) {
  if (typeof value !== 'object' || value === null) return undefined;
  const kept = Object.entries(value).filter(
    ([key, entry]) => keys.includes(key) && typeof entry === 'string',
  );
  return kept.length > 0 ? Object.fromEntries(kept) : undefined;
}

/**
 * What stays of a failed message's payload (#2076): only the listed keys, so
 * a field nobody listed goes. The ids stay at their paths, where the
 * invitation lists, the retention and an account deletion look for them.
 */
export function emptiedPayload({ payload, at }: EmptiedPayloadInput) {
  const { to, data } = (payload ?? {}) as Record<string, unknown>;
  const recipient = keptStrings({ value: to, keys: KEPT_RECIPIENT_KEYS });
  const keptData = keptStrings({ value: data, keys: KEPT_DATA_KEYS });
  return {
    ...keptStrings({ value: payload, keys: KEPT_KEYS }),
    ...(recipient && { to: recipient }),
    ...(keptData && { data: keptData }),
    emptiedAt: at,
  };
}

function reasonKind(reason: string): string {
  if (
    OWN_REASONS.has(reason) ||
    OWN_REASON_OF_KIND.test(reason) ||
    ERROR_NAME.test(reason)
  ) {
    return reason;
  }
  const kind = REFUSED_RECIPIENT.test(reason)
    ? 'Recipient refused'
    : 'Delivery failed';
  const code = FAILURE_CODE.exec(reason)?.[0];
  return code ? `${kind} (${code})` : kind;
}

/**
 * The kind of failure and its code, for a stored `last_error`: a mail server
 * or a database quotes the address and more, so only text known to be ours
 * stays word for word.
 */
export function failureKind({ lastError }: FailureKindInput): string {
  return lastError
    .split(BETWEEN_CHANNELS)
    .map((part) => {
      const channel = CHANNEL.exec(part)?.[0] ?? '';
      return `${channel}${reasonKind(part.slice(channel.length))}`;
    })
    .join('; ');
}

import type { Instant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import {
  emptiedPayload,
  failureKind,
} from '@/modules/core/domain/services/notifications/emptied-message';

const AT = '2026-11-02T12:00:00.000Z' as Instant;

describe('emptiedPayload', () => {
  it.each([null, 'text', {}])('holds only the mark for %j', (payload) => {
    expect(emptiedPayload({ payload, at: AT })).toEqual({ emptiedAt: AT });
  });

  it('drops a kept key whose value is not an id or a name of ours', () => {
    expect(
      emptiedPayload({
        payload: { kind: { name: 'Rita' }, data: { module: ['Rita'] } },
        at: AT,
      }),
    ).toEqual({ emptiedAt: AT });
  });
});

describe('failureKind', () => {
  it.each([
    'EMAIL_SEND_FAILED',
    'Error',
    'TypeError',
    'Processing lease expired too many times',
    'Email idempotency retention elapsed since the first attempt',
    'Invitation is no longer pending',
    'Invitation inviter could not be resolved',
    'Unreadable billing email',
    'Superseded by the Church offer T1 after an admin upgrade',
    'Unregistered outbox message kind "invitation.unknown"',
    'Unregistered notification kind "unknown_kind"',
    'Invalid data for notification kind "module_data_deletion_soon"',
    'email: Email idempotency retention elapsed since the first attempt',
  ])('keeps our own words: %s', (lastError) => {
    expect(failureKind({ lastError })).toBe(lastError);
  });

  it.each([
    [
      "email: Can't send mail - all recipients were rejected: 550 5.1.1 <rita@offer.test>: Recipient address rejected: User unknown",
      'email: Recipient refused (550 5.1.1)',
    ],
    [
      'email: SMTP rejected recipients: rita@offer.test, Rita Prado <r@b.test>',
      'email: Recipient refused',
    ],
    [
      'email: Message failed: 554 Message for rita@offer.test refused',
      'email: Delivery failed (554)',
    ],
    [
      'email: connect ECONNREFUSED 10.0.0.1:1025',
      'email: Delivery failed (ECONNREFUSED)',
    ],
    [
      'email: Invalid `to` field: rita.550@offer.test; inbox: Failed query: insert into "notification" params: Rita Prado',
      'email: Delivery failed; inbox: Delivery failed',
    ],
    ['Rita Prado', 'Delivery failed'],
    ['Unregistered notification kind "rita@offer.test"', 'Delivery failed'],
    ['email: a line\nrita@offer.test: 550 no', 'email: Delivery failed (550)'],
  ])('keeps only the kind and the code of %s', (lastError, kept) => {
    expect(failureKind({ lastError })).toBe(kept);
  });
});

import { bill, charge, graceTimeline, notification } from '@church/db';
import { type Instant, toDate } from '@lunalabs/time';
import { testDb as db } from '@/tests/integration/repositories/setup';

export interface InsertDueBillInput {
  churchId: string;
  /** `yyyy-MM-dd`, the 1st. */
  month: string;
  /** `yyyy-MM-dd`. */
  dueOn: string;
  status?: 'unpaid' | 'paid' | 'forgiven' | 'nothing-to-pay';
  /** A payer kept on the Bill, charged from this instant; omitted for none. */
  chargedAt?: Instant;
  /** With `chargedAt`: the payer was given after issue, at this instant. */
  payerAttachedAt?: Instant;
  /** A paid Bill gone back to unpaid, learnt at this instant. */
  reopenedAt?: Instant;
}

const PAYER = {
  payerLegalName: 'Igreja Pagadora',
  payerDocumentType: 'cnpj',
  payerDocument: '11222333000181',
  payerEmail: 'financeiro@pagadora.test',
  payerStreet: 'Rua A',
  payerNumber: '1',
  payerBairro: 'Centro',
  payerCity: 'São Paulo',
  payerUf: 'SP',
  payerCep: '01001000',
} as const;

/** One Bill of R$ 99,00 as Billing keeps it, with its first charge when it has a payer. */
export async function insertDueBill({
  churchId,
  month,
  dueOn,
  status = 'unpaid',
  chargedAt,
  payerAttachedAt,
  reopenedAt,
}: InsertDueBillInput): Promise<string> {
  const [row] = await db
    .insert(bill)
    .values({
      churchId,
      month: new Date(`${month}T00:00:00.000Z`),
      issuedAt: new Date(`${month}T03:00:00.000Z`),
      dueOn: new Date(`${dueOn}T00:00:00.000Z`),
      memberCount: 200,
      memberRange: 2,
      memberRangeFrom: 151,
      memberRangeUpTo: 500,
      totalCentavos: 9900,
      churchName: 'Overdue Church',
      status,
      forgivenReason: status === 'forgiven' ? 'waived' : null,
      ...(chargedAt ? PAYER : {}),
      payerAttachedAt: payerAttachedAt
        ? toDate({ instant: payerAttachedAt })
        : null,
      backToUnpaidAt: reopenedAt ? toDate({ instant: reopenedAt }) : null,
    })
    .returning({ id: bill.id });
  if (!row) throw new Error('The Bill was not written');
  if (chargedAt) {
    await db.insert(charge).values({
      billId: row.id,
      provider: 'fake',
      reference: `charge-${row.id}`,
      kind: 'ordinary',
      state: 'payable',
      createdAt: toDate({ instant: chargedAt }),
      stateReadAt: toDate({ instant: chargedAt }),
    });
  }
  return row.id;
}

export interface InsertGraceTimelineInput {
  billId: string;
  startsOn: string;
  lastNoticeSentAt: Instant;
  namedLockOn: string;
}

export interface InsertLastNoticeBellInput {
  billId: string;
  churchId: string;
  /** One of the Church's members. */
  userId: string;
  lockOn: string;
}

/** The last notice's bell as it arrived, naming that Lock day. */
export async function insertLastNoticeBell({
  billId,
  churchId,
  userId,
  lockOn,
}: InsertLastNoticeBellInput) {
  await db.insert(notification).values({
    userId,
    churchId,
    kind: 'bill_overdue',
    data: { billId, stage: 'last', lockOn },
    sourceOutboxId: crypto.randomUUID(),
  });
}

/** A Grace timeline whose last notice was queued, naming its Lock day. */
export async function insertGraceTimeline({
  billId,
  startsOn,
  lastNoticeSentAt,
  namedLockOn,
}: InsertGraceTimelineInput) {
  await db.insert(graceTimeline).values({
    billId,
    startsOn: new Date(`${startsOn}T00:00:00.000Z`),
    lastNoticeSentAt: toDate({ instant: lastNoticeSentAt }),
    namedLockOn: new Date(`${namedLockOn}T00:00:00.000Z`),
  });
}

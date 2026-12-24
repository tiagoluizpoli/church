import { organization, type TenancyWriter } from '@church/db';
import { NotFoundError } from '@lunalabs/building-blocks';
import { toDateColumn } from '@lunalabs/time';
import { eq, or } from 'drizzle-orm';
import { z } from 'zod';
import { billMonthOf } from './bill-month';

export interface FindChurchMonthInput {
  db: TenancyWriter;
  /** The Church's slug or id. */
  church: string;
  /** `yyyy-MM`. */
  month: string;
}

export interface ChurchMonth {
  churchId: string;
  /** The month's 1st, as `bill.month` keeps it. */
  billMonth: Date;
}

const UUID = z.uuid();

/** The Church and Bill month a simulate command names, or why it can't. */
export async function findChurchMonth({
  db,
  church,
  month,
}: FindChurchMonthInput): Promise<ChurchMonth> {
  const billMonth = toDateColumn({ day: billMonthOf(month) });
  const byId = UUID.safeParse(church).success
    ? eq(organization.id, church)
    : undefined;
  // list-order: a lookup by unique slug or primary key
  const [found] = await db
    .select({ id: organization.id })
    .from(organization)
    .where(or(eq(organization.slug, church), byId));
  if (!found) throw new NotFoundError(`No Church "${church}".`);
  return { churchId: found.id, billMonth };
}

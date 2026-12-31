import { ListPriceReader } from '@/modules/billing/application/list-price-reader';
import { DrizzleMemberCountRepository } from '@/modules/billing/infrastructure/repositories/drizzle-member-count.repository';
import { DrizzlePriceTableRepository } from '@/modules/billing/infrastructure/repositories/drizzle-price-table.repository';
import { DrizzleChurchRepository } from '@/modules/core/infrastructure/repositories/drizzle-church.repository';
import { testDb as db } from '@/tests/integration/repositories/setup';

/** Billing's list prices as the composition root builds them. */
export const buildListPriceReader = () =>
  new ListPriceReader({
    churchRepository: new DrizzleChurchRepository({ db }),
    memberCountRepository: new DrizzleMemberCountRepository({ db }),
    priceTableRepository: new DrizzlePriceTableRepository({ db }),
  });

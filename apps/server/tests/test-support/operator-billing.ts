import { buildOperatorBilling } from '@/scripts/operator-billing';
import { testDb } from '@/tests/integration/repositories/setup';
import { nullChurchIdentity } from '@/tests/test-support/church-identity-snapshotter';

/** The operator script's Billing on the test database, its Churches with no logo or accent. */
export const operatorBilling = buildOperatorBilling({
  db: testDb,
  churchIdentity: nullChurchIdentity,
});

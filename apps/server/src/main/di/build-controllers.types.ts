import type { Auth } from './build-auth.types';
import type { BillingPayments } from './build-billing-payments.types';
import type { Managers } from './build-managers.types';
import type { Services } from './build-services.types';
import type { CompositionRootDependencies } from './dependencies.types';

export interface BuildControllersInput {
  config: CompositionRootDependencies['config'];
  managers: Managers;
  services: Pick<Services, 'webShell' | 'sessionGateway'>;
  auth: Auth;
  /** Null when BILLING_PROVIDER is off. */
  billingPayments: BillingPayments | null;
}

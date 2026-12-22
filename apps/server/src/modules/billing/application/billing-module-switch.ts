import type { Instant } from '@lunalabs/time';
import type {
  IModuleSwitchBilling,
  MayTurnOnAnswer,
  ModuleSwitchBillingInput,
} from '@/modules/core/domain/contracts/application/module-switch-billing';

/** Billing's answers to the Module switch: no billing rule yet, so B1's behaviour. */
export class BillingModuleSwitch implements IModuleSwitchBilling {
  mayTurnOn(_input: ModuleSwitchBillingInput): Promise<MayTurnOnAnswer> {
    return Promise.resolve({ allowed: true });
  }

  findEarliestTurnOff({ at }: ModuleSwitchBillingInput): Promise<Instant> {
    return Promise.resolve(at);
  }

  onTurnedOn(_input: ModuleSwitchBillingInput): Promise<void> {
    return Promise.resolve();
  }
}

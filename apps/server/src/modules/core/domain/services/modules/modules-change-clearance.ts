import { ModulesChangeNotClearedError } from '../../errors/modules-change-not-cleared';
import type {
  AssertModulesChangeClearedInput,
  ClearModulesChangeInput,
  ModulesChangeClearance,
} from './modules-change-clearance.types';

/** Every clearance made, with the Church and transaction it holds for. */
const cleared = new WeakMap<object, ClearModulesChangeInput>();

/**
 * Made only once Billing answered ready to "before this Church's Modules
 * change", in `DbChurchModuleManager.clearBeforeChange`; the module-writes
 * guard refuses a call anywhere else.
 */
export function clearModulesChange({
  churchId,
  tx,
}: ClearModulesChangeInput): ModulesChangeClearance {
  const clearance = Object.freeze({ churchId }) as ModulesChangeClearance;
  cleared.set(clearance, { churchId, tx });
  return clearance;
}

/** Refuses a clearance that wasn't made, or was made for another Church or transaction. */
export function assertModulesChangeCleared({
  clearance,
  churchId,
  tx,
}: AssertModulesChangeClearedInput): void {
  const made = cleared.get(clearance);
  if (made?.churchId === churchId && made.tx === tx) return;
  throw new ModulesChangeNotClearedError();
}

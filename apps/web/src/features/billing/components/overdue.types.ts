import type { OverdueBill } from '../billing-standing.types';

export interface OverduePayButtonProps {
  bill: OverdueBill;
  /** The button's accessible name, where one screen has several. */
  label?: string;
}

export interface OverduePayFlowProps {
  bill: OverdueBill;
  onClose: () => void;
}

export interface ModulesOverdueAlertProps {
  /** `getChurchModules`'s neutral flag; undefined until it answers. */
  turnOnBlocked: boolean | undefined;
}

export interface GraceRulerProps {
  bill: OverdueBill;
}

export interface OverdueBannerTextInput {
  locked: boolean;
  lockWaiting: boolean;
  nothingToLock: boolean;
  /** The Bill whose Lock comes first; undefined until the standing answers. */
  bill?: OverdueBill;
}

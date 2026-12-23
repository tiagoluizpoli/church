import type { ReactNode } from 'react';
import type { OverdueBill } from '../billing-standing.types';

export interface OverduePayButtonProps {
  bill: OverdueBill;
  /** The button's accessible name, where one screen has several. */
  label?: string;
}

export interface OverduePayProviderProps {
  children: ReactNode;
}

export interface OverduePayWindow {
  /** As it was when the window opened. */
  bill: OverdueBill;
  /** The button that opened it, which may be gone by the time it closes. */
  trigger: HTMLElement;
}

export type OpenOverduePay = (opened: OverduePayWindow) => void;

export interface OverduePayFlowProps extends OverduePayWindow {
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

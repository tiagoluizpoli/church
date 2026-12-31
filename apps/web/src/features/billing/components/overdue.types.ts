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

export interface OverduePayControl {
  open: (opened: OverduePayWindow) => void;
  /** The Bill whose window was asked for and isn't on screen yet. */
  openingBillId?: string;
}

export interface OverduePayFlowProps extends OverduePayWindow {
  /** A window is on screen: the button stops waiting. */
  onShown: () => void;
  onClose: () => void;
}

export interface ModulesOverdueAlertProps {
  /** `getChurchModules`'s neutral flag; undefined until it answers. */
  turnOnBlocked: boolean | undefined;
}

export interface GraceRulerProps {
  bill: OverdueBill;
  /** The title then says which Bill the dates are of. */
  isOneOfSeveral: boolean;
  /** Its day came, but it waits for a running time block. */
  lockWaiting: boolean;
  /** The 1st on which the locked Modules are turned off; null while none is locked. */
  modulesOffOn: string | null;
}

export interface OverdueBannerTextInput {
  locked: boolean;
  lockWaiting: boolean;
  nothingToLock: boolean;
  /** The Bill whose Lock comes first; undefined until the standing answers. */
  bill?: OverdueBill;
}

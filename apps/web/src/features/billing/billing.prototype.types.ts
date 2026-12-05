// PROTOTYPE (#1308 Module and billing screens): throwaway, lives only on prototype/1308-module-billing-screens.
export type PaidModuleKey = 'scheduling' | 'kids';

/** off · trial · on (paid) · ending (turned off, usable until the month ends) · locked (Billing Lock, read-only) */
export type ModuleStatus = 'off' | 'trial' | 'on' | 'ending' | 'locked';

export interface MemberRange {
  label: string;
  max: number;
}

export interface PaidModule {
  key: PaidModuleKey;
  name: string;
  pitch: string;
  includes: string[];
  prices: number[];
  needsSetup: boolean;
}

export interface CoreModule {
  name: string;
  includes: string;
}

export interface ModuleState {
  status: ModuleStatus;
  trialUsed: boolean;
  trialEndsOn?: string;
  /** Turned on again after its Trial was used: pro-rated from this day. */
  chargeFrom?: string;
}

export interface BillLine {
  label: string;
  detail: string;
  amount: number;
}

export interface Bill {
  month: string;
  issuedOn: string;
  dueOn: string;
  status: 'paid' | 'open' | 'overdue' | 'preview';
  paidOn?: string;
  lines: BillLine[];
}

export interface PaymentMethod {
  kind: 'pix-auto' | 'card' | 'boleto';
  label: string;
  detail: string;
}

export interface Scenario {
  key: string;
  name: string;
  today: string;
  memberCount: number;
  modules: Record<PaidModuleKey, ModuleState>;
  current: Bill | null;
  history: Bill[];
  method: PaymentMethod | null;
  /** Billing Lock date while a Bill is overdue. */
  lockOn?: string;
  rangeNotice?: 'approaching' | 'crossed';
}

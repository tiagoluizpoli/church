import { SCHEDULING_MODULE } from '@/modules/scheduling/domain/scheduling-module';

/** The paid Modules a Church turns on or off; Core and Billing are always on. */
export const SWITCHABLE_MODULES: readonly string[] = [SCHEDULING_MODULE];

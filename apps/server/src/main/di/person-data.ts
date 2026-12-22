import { BILLING_PERSON_DATA } from '@/modules/billing/domain/person-data/billing-person-data';
import { CORE_PERSON_DATA } from '@/modules/core/domain/person-data/core-person-data';
import type { PersonDataDeclaration } from '@/modules/core/domain/person-data/person-data-declaration';
import {
  EMAIL_PERSON_DATA,
  NOTIFICATIONS_PERSON_DATA,
  PERMISSIONS_PERSON_DATA,
  TIMED_WORK_PERSON_DATA,
} from '@/modules/core/domain/person-data/supporting-modules-person-data';
import { SCHEDULING_PERSON_DATA } from '@/modules/scheduling/domain/person-data/scheduling-person-data';

/**
 * Every Module's declaration of what Account deletion does to its tables. A
 * Module joins here with its own; test 1 fails on any table nobody marks.
 */
export const PERSON_DATA_DECLARATIONS: readonly PersonDataDeclaration[] = [
  CORE_PERSON_DATA,
  BILLING_PERSON_DATA,
  SCHEDULING_PERSON_DATA,
  NOTIFICATIONS_PERSON_DATA,
  EMAIL_PERSON_DATA,
  PERMISSIONS_PERSON_DATA,
  TIMED_WORK_PERSON_DATA,
];

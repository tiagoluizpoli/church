import type { SchedulingDomainCode } from '@/modules/scheduling/api/utils/scheduling-error-table.types';
import type { CoreErrorCode } from '@/shared/api/utils/error-table.types';

/** Every code the error handler answers, from each Module's table. */
export type ErrorCode = CoreErrorCode | SchedulingDomainCode;

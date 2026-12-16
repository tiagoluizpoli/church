import type { CoreErrorCode } from '../../api/utils/error-table.types';
import type { SchedulingDomainCode } from '../../api/utils/scheduling-error-table.types';

/** Every code the error handler answers, from each Module's table. */
export type ErrorCode = CoreErrorCode | SchedulingDomainCode;

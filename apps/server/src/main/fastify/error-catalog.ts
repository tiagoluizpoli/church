import type { ErrorCode } from './error-catalog.types';
import {
  CORE_REASON_MESSAGES,
  validationReason,
} from '@/modules/core/api/utils/error-messages';
import type { DomainErrorMessageInput } from '@/modules/core/api/utils/error-messages.types';
import {
  SCHEDULING_REASON_MESSAGES,
  schedulingErrorMessage,
} from '@/modules/scheduling/api/utils/scheduling-error-messages';
import { SCHEDULING_ERROR_TABLE } from '@/modules/scheduling/api/utils/scheduling-error-table';
import { CORE_ERROR_TABLE } from '@/shared/api/utils/error-table';
import type {
  ErrorEntry,
  ErrorMessage,
  ErrorMessageInput,
  ErrorStatusInput,
} from '@/shared/api/utils/error-table.types';
import type { ValidationReason } from '@/shared/domain/errors/validation-rule-error';

/** The one table of HTTP error codes: each Module's, read together. */
export const ERROR_TABLE: Record<ErrorCode, ErrorEntry> = {
  ...CORE_ERROR_TABLE,
  ...SCHEDULING_ERROR_TABLE,
};

/** Each Module's reason wording; a reason neither words fails typecheck here. */
export const VALIDATION_REASON_MESSAGES: Record<
  ValidationReason,
  ErrorMessage
> = { ...CORE_REASON_MESSAGES, ...SCHEDULING_REASON_MESSAGES };

export function isErrorCode(code: string): code is ErrorCode {
  return Object.hasOwn(ERROR_TABLE, code);
}

/** The HTTP status for a code, or undefined when the code has no entry. */
export function errorStatus({ code }: ErrorStatusInput): number | undefined {
  return isErrorCode(code) ? ERROR_TABLE[code].status : undefined;
}

/** The catalog text for a code in a locale, or undefined when it has no entry. */
export function errorMessage({
  code,
  locale,
}: ErrorMessageInput): string | undefined {
  return isErrorCode(code)
    ? ERROR_TABLE[code].message({}, { locale })
    : undefined;
}

/** The catalog text for a domain error, or undefined when its code has no entry. */
export function domainErrorMessage({
  error,
  locale,
}: DomainErrorMessageInput): string | undefined {
  const scheduling = schedulingErrorMessage({ error, locale });
  if (scheduling !== undefined) {
    return scheduling;
  }
  const reason = validationReason(error);
  if (error.code === 'VALIDATION_ERROR' && reason) {
    return VALIDATION_REASON_MESSAGES[reason]({}, { locale });
  }
  return errorMessage({ code: error.code, locale });
}

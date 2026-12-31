import type { ErrorMessage, RefusalCode } from './error-table.types';

export interface RefusalErrorInput {
  code: RefusalCode;
  /** The code's other sentence, for a caller it is worded for; else the table's. */
  sentence?: ErrorMessage;
}

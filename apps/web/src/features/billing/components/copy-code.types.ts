import type { ReactNode } from 'react';

export interface CopyCodeInput {
  code: string;
  /** What the toast says once it is copied. */
  copied: string;
}

export interface CopyCodeProps extends CopyCodeInput {
  /** What the code is, above it. */
  title: string;
  /** The copy button's name until it is pressed. */
  label: string;
  /** The code's own test id. */
  testId: string;
  /** More to do with the code, beside its button. */
  children?: ReactNode;
}

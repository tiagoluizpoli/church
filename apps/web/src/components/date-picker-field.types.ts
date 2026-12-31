export interface PickerDateOfInput {
  /** `yyyy-MM-dd` */
  value: string;
}

export interface DatePickerFieldProps {
  id?: string;
  value: string;
  onChange: (date: string) => void;
  placeholder?: string;
  disabled?: boolean;
  /** When provided, a value shows a clear (×) control that resets this
   * field alone — independent of any surrounding form's own save/apply
   * step. Omit for date fields that don't need an individual reset. */
  onClear?: () => void;
  /** Same `yyyy-MM-dd` shape as `value`. When set, days outside
   * `[minDate, maxDate]` are disabled in the calendar grid — an invalid
   * pick is never clickable, so there's nothing to validate after the
   * fact. Either bound may be omitted to leave that side open-ended. */
  minDate?: string;
  maxDate?: string;
  'aria-labelledby'?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  'data-testid'?: string;
}

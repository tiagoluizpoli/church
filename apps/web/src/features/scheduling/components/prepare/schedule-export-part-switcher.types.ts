export interface ScheduleExportPartSwitcherProps {
  /** Each part's name, in order. */
  names: string[];
  /** The 1-based part shown. */
  value: number;
  onChange: (part: number) => void;
}

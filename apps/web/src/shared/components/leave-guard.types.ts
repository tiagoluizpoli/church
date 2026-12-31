export interface LeaveGuardProps {
  /** Read at navigation time, so a save that navigates on success can let itself out. */
  shouldBlock: () => boolean;
  description: string;
}

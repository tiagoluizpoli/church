export interface PublicSwitchFieldProps {
  id: string;
  testIdPrefix: string;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
}

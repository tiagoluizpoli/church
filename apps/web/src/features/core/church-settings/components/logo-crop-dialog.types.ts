import type {
  LogoLayout,
  Size,
} from '@/features/core/church-settings/logo-crop';

export interface LogoCropDialogProps {
  /** The picked image; the dialog is open while there is one. */
  file: File | null;
  /** The Church's name as the form stands, for the previews. */
  churchName: string;
  /** The Church's accent as `#rrggbb`, or null: the accent fill and the email preview. */
  accentColor: string | null;
  /** The framed PNG. */
  onConfirm: (file: File) => void;
  onCancel: () => void;
}

export interface Offset {
  dx: number;
  dy: number;
}

export interface Point {
  x: number;
  y: number;
}

export type CropEditorProps = Omit<LogoCropDialogProps, 'file'> & {
  file: File;
};

export interface DrawLogoInput {
  source: HTMLImageElement;
  layout: LogoLayout;
  /** Painted under the logo first, or null to keep it transparent. */
  color: string | null;
}

export interface ProbeInput {
  source: HTMLImageElement;
  image: Size;
}

export interface DistanceInput {
  a: Point;
  b: Point;
}

export interface SegmentedOption<Value extends string> {
  value: Value;
  label: string;
}

export interface SegmentedProps<Value extends string> {
  labelledBy: string;
  value: Value;
  options: SegmentedOption<Value>[];
  disabled?: boolean;
  onChange: (value: Value) => void;
}

export interface LogoPreviewsProps {
  churchName: string;
  accentColor: string | null;
  /** The in-progress result as a data URL. */
  logoUrl: string | null;
}

export interface SidebarPreviewProps {
  name: string;
  logoUrl: string | null;
  dark: boolean;
}

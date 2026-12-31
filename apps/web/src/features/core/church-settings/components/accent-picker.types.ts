export interface Swatch {
  hex: string;
  name: () => string;
}

export interface AccentPickerProps {
  value: string | null;
  error?: string;
  /** 44 px swatches on touch screens. */
  touch: boolean;
  onChange: (value: string | null) => void;
}

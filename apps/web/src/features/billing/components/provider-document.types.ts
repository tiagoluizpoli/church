export interface ProviderDocumentText {
  /** On the button, before the link is asked. */
  download: string;
  /** The button's whole name, where the page has several. */
  downloadName?: string;
  /** On the link, once it came. */
  open: string;
  openName?: string;
}

export interface ProviderDocumentProps {
  text: ProviderDocumentText;
  /** The document's link, once asked and answered. */
  url?: string;
  /** The file's name, where the browser may choose it. */
  fileName: string;
  isPending: boolean;
  onAsk: () => void;
  /** A table row's size. */
  compact?: boolean;
}

export interface ProviderDocumentErrorProps {
  error: unknown;
  /** The refusal whose own message is shown. */
  refusal: string;
  /** Any other failure. */
  failed: string;
}

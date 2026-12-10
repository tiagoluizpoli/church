export interface ExportZipNameInput {
  /** The localized "Escala - <Ministry> - <Cycle>". */
  name: string;
  isDraft: boolean;
  /** When the ZIP holds one part (Baixar esta parte), the part's name. */
  partName: string | null;
}

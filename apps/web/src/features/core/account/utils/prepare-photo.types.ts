/** A picture ready to crop, or why the picker refused it before any upload. */
export type PreparedPhoto =
  | { file: File; error?: never }
  | { file?: never; error: string };

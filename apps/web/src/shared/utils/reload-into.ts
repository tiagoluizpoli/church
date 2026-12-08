interface ReloadIntoInput {
  destination: string;
}

/**
 * A full page load into the destination. Switching Church starts the app
 * fresh, so nothing from the previous Church survives in memory.
 */
export function reloadInto({ destination }: ReloadIntoInput): void {
  window.location.assign(destination);
}

export interface RedactUrlInput {
  url: string;
}

export interface AllowedHeadersInput {
  headers: Record<string, unknown>;
}

export interface IsAllowedTagInput {
  name: string;
  value: unknown;
}

export interface ScrubEventInput {
  event: unknown;
  /**
   * Our own report, not a browser's through the tunnel: only then are
   * Billing's invoice context and fingerprint kept.
   */
  isFromServer?: boolean;
}

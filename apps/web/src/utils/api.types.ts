export interface CreateQueryClientInput {
  onSessionExpired?: () => void;
}

export interface RetryInput {
  failureCount: number;
  error: Error;
  serverErrorRetries: number;
}

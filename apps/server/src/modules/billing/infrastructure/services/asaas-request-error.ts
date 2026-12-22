import type { AsaasMethod, AsaasRequestErrorInput } from './asaas-client.types';

/**
 * Asaas answered a request with an error. The message names the call, the
 * status and Asaas's error codes only: never a body, which may hold a payer's
 * name or document.
 */
export class AsaasRequestError extends Error {
  readonly method: AsaasMethod;
  readonly path: string;
  readonly status: number;
  readonly codes: string[];

  constructor({ method, path, status, codes }: AsaasRequestErrorInput) {
    super(
      `Asaas answered ${status} to ${method} ${path}${codes.length > 0 ? ` (${codes.join(', ')})` : ''}.`,
    );
    this.name = 'AsaasRequestError';
    this.method = method;
    this.path = path;
    this.status = status;
    this.codes = codes;
  }
}

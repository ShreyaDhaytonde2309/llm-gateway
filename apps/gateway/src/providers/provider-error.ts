import { HttpError } from '../utils/http-error.js';

const RETRYABLE_CLIENT_STATUSES = new Set([401, 403, 408, 429]);

export class ProviderError extends HttpError {
  readonly retryable: boolean;

  constructor(message: string, retryable: boolean) {
    super(502, message);
    this.name = 'ProviderError';
    this.retryable = retryable;
  }
}

export function isRetryableStatus(status: number): boolean {
  return status >= 500 || RETRYABLE_CLIENT_STATUSES.has(status);
}

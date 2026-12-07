import { ApiError } from '../../lib/api';

type AuthTraceDetails = Record<string, boolean | string | number | null | undefined>;

export function authTrace(event: string, details: AuthTraceDetails = {}): void {
  if (__DEV__ && process.env.NODE_ENV !== 'test') {
    console.info('[AuthTrace]', event, details);
  }
}

export function authTraceError(error: unknown): AuthTraceDetails {
  const message =
    error instanceof Error ? redactSensitiveText(error.message).slice(0, 240) : undefined;

  if (error instanceof ApiError) {
    return {
      errorName: error.name,
      statusCode: error.statusCode,
      code: error.code,
      message,
    };
  }

  return {
    errorName: error instanceof Error ? error.name : typeof error,
    message,
  };
}

function redactSensitiveText(value: string): string {
  return value
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[redacted-token]');
}

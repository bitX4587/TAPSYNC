/**
 * Refresh Token Failure Callbacks
 *
 * This module provides a callback mechanism for handling refresh token failures.
 * Separated to avoid circular dependencies between api.ts and auth-context.tsx.
 */

type RefreshFailureCallback = () => void;

let refreshFailureCallback: RefreshFailureCallback | null = null;

/**
 * Register a callback to be invoked when refresh token fails
 */
export function registerRefreshFailureCallback(callback: RefreshFailureCallback): void {
  refreshFailureCallback = callback;
}

/**
 * Trigger the registered refresh failure callback
 */
export function triggerRefreshFailure(): void {
  if (refreshFailureCallback) {
    refreshFailureCallback();
  }
}

/**
 * Unregister the refresh failure callback
 */
export function unregisterRefreshFailureCallback(): void {
  refreshFailureCallback = null;
}

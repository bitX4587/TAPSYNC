/**
 * Auth service for anonymous account creation and authentication
 * Implements Requirements 1.1, 1.2, 2.1
 */

import { ApiError, api, getApiHostForLogs, tokenStorage } from '../../lib/api';

import { authTrace, authTraceError } from './auth-debug';

/**
 * Response from POST /auth/anonymous
 */
export interface AnonymousAccountResult {
  accessToken: string;
  refreshToken: string;
  user: {
    publicId: string;
  };
}

export type RestoreCredentials =
  | { googleIdToken: string; email?: never; password?: never; recoveryCode?: never }
  | { email: string; password: string; googleIdToken?: never; recoveryCode?: never }
  | { recoveryCode: string; googleIdToken?: never; email?: never; password?: never };

export interface RestoreAccountResult {
  accessToken: string;
  refreshToken: string;
  user: {
    publicId: string;
  };
}

/**
 * Create an anonymous account and store tokens
 * 
 * This is called on first app open when no session exists.
 * The API creates a credential-less account with a generated publicId
 * and returns tokens that are stored in expo-secure-store.
 * 
 * Requirements: 1.1, 1.2, 2.1, 2.2
 */
export async function createAnonymousAccount(): Promise<AnonymousAccountResult> {
  authTrace('anonymous account request started');

  // Call the API without auth (withAuth: false)
  let result: AnonymousAccountResult;
  try {
    result = await api.post<AnonymousAccountResult>(
      '/auth/anonymous',
      {},
      { withAuth: false, autoRefresh: false }
    );
    authTrace('anonymous account response received', {
      hasAccessToken: Boolean(result.accessToken),
      hasRefreshToken: Boolean(result.refreshToken),
      hasPublicId: Boolean(result.user?.publicId),
    });
  } catch (error) {
    authTrace('anonymous account request failed', {
      errorName: error instanceof Error ? error.name : typeof error,
      statusCode: error instanceof ApiError ? error.statusCode : undefined,
      code: error instanceof ApiError ? error.code : undefined,
    });
    throw error;
  }

  // Store the tokens securely
  try {
    await tokenStorage.setTokens(result.accessToken, result.refreshToken);
    authTrace('anonymous account tokens stored');
  } catch (error) {
    authTrace('anonymous account token storage failed', {
      errorName: error instanceof Error ? error.name : typeof error,
    });
    throw error;
  }

  return result;
}

/**
 * Restore an account using the active session as the caller, then replace its
 * tokens only after the API has successfully authenticated the recovery method.
 */
export async function restoreAccount(
  credentials: RestoreCredentials,
): Promise<RestoreAccountResult> {
  authTrace('account restore request started');
  const result = await api.post<RestoreAccountResult>('/auth/restore', credentials);
  authTrace('account restore response received', {
    hasAccessToken: Boolean(result.accessToken),
    hasRefreshToken: Boolean(result.refreshToken),
    hasPublicId: Boolean(result.user?.publicId),
  });

  await tokenStorage.setTokens(result.accessToken, result.refreshToken);
  authTrace('restored account tokens stored');
  return result;
}

/**
 * Check if user has an existing session
 * 
 * Returns true if a refresh token exists in secure storage.
 * This is used to determine if we should go to the dashboard
 * or show the welcome screen.
 * 
 * Requirements: 1.2
 */
export async function hasExistingSession(): Promise<boolean> {
  const refreshToken = await tokenStorage.getRefreshToken();
  authTrace('secure session lookup complete', { hasRefreshToken: refreshToken !== null });
  return refreshToken !== null;
}

/**
 * Clear the current session
 * This is exported for use in the restore flow and explicit sign-out
 */
export async function clearSession(): Promise<void> {
  await tokenStorage.clearTokens();
}

/**
 * Link Google account to the current user
 * 
 * Requirements: 1.4, 1.6
 */
export async function linkGoogleAccount(idToken: string): Promise<void> {
  await api.post('/auth/link/google', { idToken });
}

/**
 * Link email and password to the current user
 * 
 * Sends a verification email (email will count as recovery method after verification).
 * Requirements: 1.5, 1.6
 */
export async function linkEmailAccount(email: string, password: string): Promise<void> {
  const path = '/auth/link/email';
  authTrace('email link request started', { apiHost: getApiHostForLogs(), path });
  try {
    await api.post(path, { email, password });
    authTrace('email link request succeeded', { path });
  } catch (error: unknown) {
    authTrace('email link request failed', { path, ...authTraceError(error) });
    throw error;
  }
}

export interface EmailVerificationStatus {
  pending: boolean;
}

export async function getEmailVerificationStatus(): Promise<EmailVerificationStatus> {
  const path = '/auth/email-verification/status';
  authTrace('email verification status request started', {
    apiHost: getApiHostForLogs(),
    path,
  });
  try {
    const status = await api.get<EmailVerificationStatus>(path);
    authTrace('email verification status request succeeded', {
      path,
      pending: status.pending,
    });
    return status;
  } catch (error: unknown) {
    authTrace('email verification status request failed', {
      path,
      ...authTraceError(error),
    });
    throw error;
  }
}

export async function resendEmailVerification(): Promise<void> {
  const path = '/auth/email-verification/resend';
  authTrace('email verification resend request started', {
    apiHost: getApiHostForLogs(),
    path,
  });
  try {
    await api.post(path, {});
    authTrace('email verification resend request succeeded', { path });
  } catch (error: unknown) {
    authTrace('email verification resend request failed', {
      path,
      ...authTraceError(error),
    });
    throw error;
  }
}

/**
 * Response from POST /auth/recovery-code
 */
export interface RecoveryCodeResult {
  code: string;
}

/**
 * Generate (or regenerate) a recovery code for the current user
 * 
 * The code is returned once and should be shown to the user.
 * Calling this again will invalidate the previous code.
 * 
 * Requirements: 1.7
 */
export async function generateRecoveryCode(): Promise<RecoveryCodeResult> {
  return await api.post<RecoveryCodeResult>('/auth/recovery-code');
}

/**
 * Check whether the current account has at least one recovery method
 * (Google linked, email linked, or recovery code generated).
 * 
 * Requirements: 1.10
 */
export async function checkAccountSecured(): Promise<boolean> {
  try {
    const profile = await api.get<{
      hasEmailLinked: boolean;
      hasGoogleLinked: boolean;
      hasRecoveryCode: boolean;
    }>('/user/me');

    return (
      profile.hasEmailLinked ||
      profile.hasGoogleLinked ||
      profile.hasRecoveryCode
    );
  } catch {
    // If we can't verify, err on the side of caution and treat as secured
    // so we don't block sign-out incorrectly on a network error.
    return true;
  }
}


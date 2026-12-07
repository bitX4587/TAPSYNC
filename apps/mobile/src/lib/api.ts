/**
 * API client with token refresh interceptor and expo-secure-store integration.
 * Handles authentication, token storage, and automatic token refresh.
 */

import { triggerRefreshFailure } from './refresh-callbacks';
import { tokenStorage } from './token-storage';

// API base URL from environment
const apiBaseUrlValue: unknown = process.env.EXPO_PUBLIC_API_URL;
const API_BASE_URL =
  typeof apiBaseUrlValue === 'string' && apiBaseUrlValue.trim()
    ? apiBaseUrlValue.trim()
    : 'http://localhost:3001';

export function getApiHostForLogs(): string {
  try {
    return new URL(API_BASE_URL).host;
  } catch {
    return 'invalid-api-url';
  }
}

// Re-export tokenStorage for backward compatibility
export { tokenStorage };

/**
 * API error class for structured error handling
 */
export class ApiError extends Error {
  constructor(
    message: string,
    public statusCode: number,
    public code?: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/**
 * Refresh token response type
 */
interface RefreshTokenResponse {
  accessToken: string;
  refreshToken: string;
}

function isRefreshTokenResponse(value: unknown): value is RefreshTokenResponse {
  return (
    typeof value === 'object' &&
    value !== null &&
    'accessToken' in value &&
    typeof value.accessToken === 'string' &&
    'refreshToken' in value &&
    typeof value.refreshToken === 'string'
  );
}

/**
 * Flag to prevent multiple concurrent refresh attempts
 */
let isRefreshing = false;
let refreshPromise: Promise<string> | null = null;

/**
 * Refresh the access token using the refresh token
 */
async function refreshAccessToken(): Promise<string> {
  // If already refreshing, return the existing promise
  if (isRefreshing && refreshPromise) {
    return refreshPromise;
  }

  isRefreshing = true;

  refreshPromise = (async () => {
    try {
      const refreshToken = await tokenStorage.getRefreshToken();

      if (!refreshToken) {
        throw new ApiError('No refresh token available', 401, 'NO_REFRESH_TOKEN');
      }

      const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ refreshToken }),
      });

      if (!response.ok) {
        // Refresh token is invalid, expired, or the family was revoked (Req 1.11).
        // `triggerRefreshFailure` clears tokens and notifies the auth context so
        // the app can redirect the user back to the entry screen.
        await triggerRefreshFailure();
        throw new ApiError('Token refresh failed', response.status, 'REFRESH_FAILED');
      }

      const data: unknown = await response.json();
      if (!isRefreshTokenResponse(data)) {
        throw new ApiError(
          'Invalid token refresh response',
          502,
          'INVALID_REFRESH_RESPONSE',
        );
      }

      // Store new tokens
      await tokenStorage.setTokens(data.accessToken, data.refreshToken);

      return data.accessToken;
    } finally {
      isRefreshing = false;
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

/**
 * API client options
 */
export interface ApiRequestOptions extends RequestInit {
  /**
   * Whether to include the access token in the Authorization header
   * @default true
   */
  withAuth?: boolean;

  /**
   * Whether to automatically retry with token refresh on 401
   * @default true
   */
  autoRefresh?: boolean;
}

/**
 * Make an authenticated API request with automatic token refresh
 */
export async function apiRequest<T = unknown>(
  endpoint: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const {
    withAuth = true,
    autoRefresh = true,
    headers = {},
    ...fetchOptions
  } = options;

  const url = endpoint.startsWith('http') ? endpoint : `${API_BASE_URL}${endpoint}`;

  // Prepare headers - don't set Content-Type for FormData,
  // the runtime sets the multipart boundary automatically.
  const isFormData = fetchOptions.body instanceof FormData;
  const requestHeaders: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(headers as Record<string, string>),
  };

  // Add access token if auth is required
  if (withAuth) {
    const accessToken = await tokenStorage.getAccessToken();
    if (accessToken) {
      requestHeaders['Authorization'] = `Bearer ${accessToken}`;
    }
  }

  // Make the request
  let response = await fetch(url, {
    ...fetchOptions,
    headers: requestHeaders,
  });

  // Handle 401 with automatic token refresh
  if (response.status === 401 && withAuth && autoRefresh) {
    try {
      // Refresh the access token
      const newAccessToken = await refreshAccessToken();

      // Retry the request with the new token
      requestHeaders['Authorization'] = `Bearer ${newAccessToken}`;
      response = await fetch(url, {
        ...fetchOptions,
        headers: requestHeaders,
      });
    } catch (refreshError) {
      // If refresh fails, re-throw the original error
      if (refreshError instanceof ApiError) {
        throw refreshError;
      }
      throw new ApiError(
        'Authentication failed',
        401,
        'AUTH_FAILED',
        refreshError,
      );
    }
  }

  // Parse response
  const contentType = response.headers.get('content-type');
  const isJson = contentType?.includes('application/json');

  let data: unknown;
  if (isJson) {
    data = await response.json();
  } else {
    data = await response.text();
  }

  // Handle error responses
  if (!response.ok) {
    const errorData =
      typeof data === 'object' && data !== null ? data : undefined;
    const responseMessage =
      errorData && 'message' in errorData && typeof errorData.message === 'string'
        ? errorData.message
        : typeof data === 'string' && data.trim() && !data.trimStart().startsWith('<')
          ? data.trim().slice(0, 240)
          : undefined;
    const responseCode =
      errorData && 'code' in errorData && typeof errorData.code === 'string'
        ? errorData.code
        : undefined;
    const responseDetails =
      errorData && 'details' in errorData ? errorData.details : undefined;

    throw new ApiError(
      responseMessage || `API request failed with status ${response.status}`,
      response.status,
      responseCode,
      responseDetails,
    );
  }

  return data as T;
}

/**
 * Convenience methods for common HTTP methods
 */
export const api = {
  get: <T = unknown>(endpoint: string, options?: ApiRequestOptions) =>
    apiRequest<T>(endpoint, { ...options, method: 'GET' }),

  post: <T = unknown>(endpoint: string, body?: unknown, options?: ApiRequestOptions) =>
    apiRequest<T>(endpoint, {
      ...options,
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
    }),

  patch: <T = unknown>(endpoint: string, body?: unknown, options?: ApiRequestOptions) =>
    apiRequest<T>(endpoint, {
      ...options,
      method: 'PATCH',
      body: body ? JSON.stringify(body) : undefined,
    }),

  put: <T = unknown>(endpoint: string, body?: unknown, options?: ApiRequestOptions) =>
    apiRequest<T>(endpoint, {
      ...options,
      method: 'PUT',
      body: body ? JSON.stringify(body) : undefined,
    }),

  delete: <T = unknown>(endpoint: string, options?: ApiRequestOptions) =>
    apiRequest<T>(endpoint, { ...options, method: 'DELETE' }),
};

/**
 * Check if the user is authenticated (has tokens stored)
 */
export async function isAuthenticated(): Promise<boolean> {
  const refreshToken = await tokenStorage.getRefreshToken();
  return refreshToken !== null;
}

/**
 * Sign out the user by clearing all tokens
 */
export async function signOut(): Promise<void> {
  try {
    // Call logout endpoint to invalidate refresh token on server
    await api.post('/auth/logout', undefined, { autoRefresh: false });
  } catch (error) {
    // Continue even if logout request fails
    console.warn('Logout request failed:', error);
  } finally {
    // Always clear local tokens
    await tokenStorage.clearTokens();
  }
}

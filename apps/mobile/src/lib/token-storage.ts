/**
 * Token Storage
 *
 * Securely stores access and refresh tokens in Expo SecureStore.
 * This module is separated to avoid circular dependencies between api.ts and auth-context.tsx.
 */

import * as SecureStore from 'expo-secure-store';

// Token storage keys (alphanumeric, dots, dashes, underscores only for Android compatibility)
const ACCESS_TOKEN_KEY = 'tapsync_accessToken';
const REFRESH_TOKEN_KEY = 'tapsync_refreshToken';

/**
 * Token storage utilities for secure token management.
 */
export const tokenStorage = {
  /**
   * Save access token to secure storage
   */
  async setAccessToken(token: string): Promise<void> {
    await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, token);
  },

  /**
   * Get access token from secure storage
   */
  async getAccessToken(): Promise<string | null> {
    return await SecureStore.getItemAsync(ACCESS_TOKEN_KEY);
  },

  /**
   * Save refresh token to secure storage
   */
  async setRefreshToken(token: string): Promise<void> {
    await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, token);
  },

  /**
   * Get refresh token from secure storage
   */
  async getRefreshToken(): Promise<string | null> {
    return await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
  },

  /**
   * Clear both tokens from secure storage
   */
  async clearTokens(): Promise<void> {
    await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY);
    await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
  },

  /**
   * Save both tokens at once
   */
  async setTokens(accessToken: string, refreshToken: string): Promise<void> {
    await Promise.all([
      SecureStore.setItemAsync(ACCESS_TOKEN_KEY, accessToken),
      SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken),
    ]);
  },
};

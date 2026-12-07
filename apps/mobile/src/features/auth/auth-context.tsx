/**
 * Auth context — exposes isAuthenticated, isLoading, and userId
 * to the entire component tree.
 *
 * The provider subscribes to token-storage changes so that every
 * sign-in, sign-out, or refresh-failure is immediately reflected
 * across all screens without any additional prop drilling.
 *
 * Requirements: 1.2, 1.11, 1.12
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { AppStateStatus } from 'react-native';
import { AppState } from 'react-native';

import {
  registerRefreshFailureCallback,
  unregisterRefreshFailureCallback,
} from '../../lib/refresh-callbacks';
import { tokenStorage } from '../../lib/token-storage';

import { authTrace, authTraceError } from './auth-debug';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface AuthState {
  /** Whether the user currently has a valid session (refresh token present) */
  isAuthenticated: boolean;
  /** True while we are reading token storage on mount / app foreground */
  isLoading: boolean;
  /**
   * The public user id stored by `useCreateAnonymousAccount` in React Query
   * cache key ['auth', 'publicId'].  Populated after account creation.
   * Null until then.
   */
  userId: string | null;
}

interface AuthContextValue extends AuthState {
  /**
   * Manually re-evaluate the session state.
   * Called by AuthProvider internally; also useful for testing.
   */
  refresh: () => Promise<void>;
  /**
   * Handle a refresh-token failure (reuse / revocation).
   * Clears tokens, signals unauthenticated, and is forwarded to callers
   * (e.g. the API client) via the `onRefreshFailure` callback registered
   * with `registerRefreshFailureHandler`.
   */
  handleRefreshFailure: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// ---------------------------------------------------------------------------
// Callback registry — moved to lib/refresh-callbacks.ts to avoid circular deps
// ---------------------------------------------------------------------------

// Re-export for backward compatibility with external callers
export { triggerRefreshFailure } from '../../lib/refresh-callbacks';

// ---------------------------------------------------------------------------
// AuthProvider
// ---------------------------------------------------------------------------

interface AuthProviderProps {
  children: React.ReactNode;
  /**
   * Injected QueryClient clear function so this module doesn't need to
   * import queryClient directly (avoids circular deps & eases testing).
   */
  onSignOut?: () => void;
}

export function AuthProvider({ children, onSignOut }: AuthProviderProps) {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);

  // Keep a stable ref to onSignOut to avoid re-registering on every render
  const onSignOutRef = useRef(onSignOut);
  useEffect(() => {
    onSignOutRef.current = onSignOut;
  });

  /**
   * Read token storage and update auth state.
   */
  const refresh = useCallback(async () => {
    authTrace('auth refresh started');
    const refreshToken = await tokenStorage.getRefreshToken();
    const hasRefreshToken = refreshToken !== null;
    setIsAuthenticated(hasRefreshToken);
    authTrace('auth refresh completed', { hasRefreshToken });
  }, []);

  /**
   * Called when the API client detects a revoked token family (Req 1.11).
   * Clears tokens, updates state, and calls the optional onSignOut callback
   * so the root layout can clear React Query cache and navigate to `/`.
   */
  const handleRefreshFailure = useCallback(async () => {
    authTrace('handling refresh-token failure');
    await tokenStorage.clearTokens();
    setIsAuthenticated(false);
    setUserId(null);
    onSignOutRef.current?.();
    authTrace('refresh-token failure handled');
  }, []);

  // On mount: read the initial auth state and register the global handler
  useEffect(() => {
    let mounted = true;

    const init = async () => {
      authTrace('auth provider mounted; reading initial session');
      setIsLoading(true);
      const refreshToken = await tokenStorage.getRefreshToken();
      if (mounted) {
        const hasRefreshToken = refreshToken !== null;
        setIsAuthenticated(hasRefreshToken);
        setIsLoading(false);
        authTrace('initial session read completed', { hasRefreshToken });
      }
    };

    void init().catch((error: unknown) => {
      console.error('Failed to initialize auth state', authTraceError(error));
    });

    // Register the global callback so the API client can call it
    registerRefreshFailureCallback(handleRefreshFailure);

    return () => {
      mounted = false;
      authTrace('auth provider unmounted');
      unregisterRefreshFailureCallback();
    };
  }, [handleRefreshFailure]);

  // Re-check auth state whenever the app comes back to the foreground.
  // This catches the edge-case where tokens were cleared by another tab/process.
  useEffect(() => {
    const handleAppStateChange = (nextState: AppStateStatus) => {
      authTrace('app state changed', { nextState });
      if (nextState === 'active') {
        void refresh().catch((error: unknown) => {
          console.error('Failed to refresh auth state on app foreground', authTraceError(error));
        });
      }
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => subscription.remove();
  }, [refresh]);

  const value: AuthContextValue = {
    isAuthenticated,
    isLoading,
    userId,
    refresh,
    handleRefreshFailure,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// ---------------------------------------------------------------------------
// Consumer hook
// ---------------------------------------------------------------------------

/**
 * Returns the current auth context value.
 * Must be called inside an `<AuthProvider>`.
 */
export function useAuthContext(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuthContext must be used inside <AuthProvider>');
  }
  return ctx;
}

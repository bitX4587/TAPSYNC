/**
 * Hook for managing the security warning banner state
 * 
 * Handles:
 * - Dismissal state persistence
 * - Detection of unsecured accounts (no recovery method)
 * - Re-showing banner after first card programmed
 * 
 * Requirements: 1.9
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';

import { useUserProfile, USER_PROFILE_QUERY_KEY } from '../user/use-user-profile';

const STORAGE_KEY = 'tapsync_security_warning_dismissed';
const STORAGE_KEY_FIRST_CARD = 'tapsync_first_card_programmed';

interface UseSecurityWarningResult {
  /** Whether the banner should be visible */
  showBanner: boolean;
  /** Whether the account has at least one recovery method */
  hasRecoveryMethod: boolean;
  /** Whether data is still loading */
  loading: boolean;
  /** Dismiss the banner (persisted to storage) */
  dismissBanner: () => Promise<void>;
  /** Check if this is the first card programmed and show banner if so */
  checkFirstCardProgrammed: () => Promise<void>;
  /** Manually refresh the recovery method status */
  refresh: () => Promise<void>;
}

/**
 * Hook to manage security warning banner visibility
 * 
 * The banner is shown when:
 * 1. User has no recovery method AND has not dismissed it
 * 2. User just programmed their first card (even if previously dismissed)
 *
 * Uses `useUserProfile` from React Query to avoid duplicate un-cached fetch loops.
 *
 * @returns Banner state and control functions
 */
export function useSecurityWarning(): UseSecurityWarningResult {
  const queryClient = useQueryClient();
  const { data: profile, isLoading: isProfileLoading } = useUserProfile();

  const [dismissed, setDismissed] = useState(false);
  const [isStorageLoading, setIsStorageLoading] = useState(true);

  // Derive recovery status directly from the React Query profile cache
  const hasRecoveryMethod = profile
    ? Boolean(profile.hasEmailLinked || profile.hasGoogleLinked || profile.hasRecoveryCode)
    : true; // Default to true while loading/on error to avoid false banner warning

  /**
   * Load dismissed state from storage
   */
  useEffect(() => {
    let mounted = true;

    AsyncStorage.getItem(STORAGE_KEY)
      .then((value) => {
        if (mounted) {
          setDismissed(value === 'true');
          setIsStorageLoading(false);
        }
      })
      .catch((error) => {
        console.error('Failed to load dismissed state:', error);
        if (mounted) {
          setIsStorageLoading(false);
        }
      });

    return () => {
      mounted = false;
    };
  }, []);

  const showBanner = !isProfileLoading && !isStorageLoading && !hasRecoveryMethod && !dismissed;

  /**
   * Dismiss the banner and persist to storage
   */
  const dismissBanner = useCallback(async () => {
    try {
      await AsyncStorage.setItem(STORAGE_KEY, 'true');
      setDismissed(true);
    } catch (error) {
      console.error('Failed to save dismissed state:', error);
      setDismissed(true);
    }
  }, []);

  /**
   * Check if this is the first card programmed
   * If so, re-show the banner (Requirement 1.9)
   */
  const checkFirstCardProgrammed = useCallback(async () => {
    try {
      const firstCardShown = await AsyncStorage.getItem(STORAGE_KEY_FIRST_CARD);
      
      if (firstCardShown === 'true') {
        return;
      }

      if (!hasRecoveryMethod) {
        await AsyncStorage.setItem(STORAGE_KEY_FIRST_CARD, 'true');
        await AsyncStorage.removeItem(STORAGE_KEY);
        setDismissed(false);
      }
    } catch (error) {
      console.error('Failed to check first card programmed:', error);
    }
  }, [hasRecoveryMethod]);

  /**
   * Manually refresh recovery method status via React Query
   */
  const refresh = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: USER_PROFILE_QUERY_KEY });
  }, [queryClient]);

  return {
    showBanner,
    hasRecoveryMethod,
    loading: isProfileLoading || isStorageLoading,
    dismissBanner,
    checkFirstCardProgrammed,
    refresh,
  };
}

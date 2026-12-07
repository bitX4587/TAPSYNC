import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import {
  createAnonymousAccount,
  hasExistingSession,
  restoreAccount,
  useAuthContext,
  type RestoreCredentials,
} from '../features/auth';
import { debugTrace } from '../lib/debug-trace';

type RestoreMethod = 'email' | 'code';

export default function Restore() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { refresh } = useAuthContext();
  const [method, setMethod] = useState<RestoreMethod | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [loadingMethod, setLoadingMethod] = useState<RestoreMethod | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [temporaryAccountCreated, setTemporaryAccountCreated] = useState(false);

  const handleBack = () => {
    debugTrace('account_restore', 'back_pressed', {
      temporaryAccountCreated,
    });
    if (temporaryAccountCreated) {
      router.replace('/(tabs)/home');
      return;
    }
    router.back();
  };

  const runRestore = async (
    restoreMethod: RestoreMethod,
    getCredentials: () =>
      | RestoreCredentials
      | null
      | Promise<RestoreCredentials | null>,
  ) => {
    debugTrace('account_restore', 'started', { method: restoreMethod });
    setLoadingMethod(restoreMethod);
    setError(null);

    try {
      const credentials = await getCredentials();
      if (!credentials) {
        return;
      }

      if (!(await hasExistingSession())) {
        const temporaryAccount = await createAnonymousAccount();
        setTemporaryAccountCreated(true);
        queryClient.setQueryData(['auth', 'hasSession'], true);
        queryClient.setQueryData(['auth', 'publicId'], temporaryAccount.user.publicId);
        await refresh();
      }

      await restoreAccount(credentials);
      debugTrace('account_restore', 'succeeded', { method: restoreMethod });
      queryClient.clear();
      await refresh();
      router.replace('/(tabs)/home');
    } catch (restoreError) {
      debugTrace('account_restore', 'failed', {
        method: restoreMethod,
        errorName: restoreError instanceof Error ? restoreError.name : typeof restoreError,
      });
      setError(
        restoreError instanceof Error
          ? restoreError.message
          : 'Unable to restore the account. Please try again.',
      );
    } finally {
      setLoadingMethod(null);
    }
  };

  const handleEmailRestore = () => {
    debugTrace('account_restore', 'email_submit_pressed');
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || password.length < 8) {
      setError('Enter your email and a password of at least 8 characters.');
      return;
    }

    return runRestore('email', () => ({
      email: normalizedEmail,
      password,
    }));
  };

  const handleCodeRestore = () => {
    debugTrace('account_restore', 'recovery_code_submit_pressed');
    const normalizedCode = recoveryCode.trim().toLowerCase();
    if (!normalizedCode) {
      setError('Enter the recovery code you saved when securing your account.');
      return;
    }

    return runRestore('code', () => ({ recoveryCode: normalizedCode }));
  };

  const isLoading = loadingMethod !== null;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.header}>
        <TouchableOpacity
          onPress={handleBack}
          style={styles.backButton}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Restore or Switch Account</Text>
        <Text style={styles.subtitle}>
          Sign in with a recovery method linked to the account you want to use.
        </Text>
      </View>

      <View style={styles.options}>
        <TouchableOpacity
          style={[styles.optionCard, method === 'email' && styles.optionCardSelected]}
          onPress={() => {
            setMethod('email');
            setError(null);
            debugTrace('account_restore', 'method_selected', { method: 'email' });
          }}
          disabled={isLoading}
          activeOpacity={0.7}
          accessibilityRole="button"
        >
          <View style={styles.optionIcon}>
            <Text style={styles.optionIconText}>@</Text>
          </View>
          <View style={styles.optionContent}>
            <Text style={styles.optionTitle}>Use Email & Password</Text>
            <Text style={styles.optionDescription}>
              Available after you verify the address using the link sent to your inbox.
            </Text>
          </View>
          <Text style={styles.optionArrow}>{method === 'email' ? '⌄' : '→'}</Text>
        </TouchableOpacity>

        {method === 'email' && (
          <View style={styles.form}>
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              placeholder="Email address"
              placeholderTextColor="#8A8A8A"
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              textContentType="emailAddress"
              editable={!isLoading}
              accessibilityLabel="Email address"
            />
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              placeholder="Password"
              placeholderTextColor="#8A8A8A"
              secureTextEntry
              autoComplete="password"
              textContentType="password"
              editable={!isLoading}
              accessibilityLabel="Password"
            />
            <TouchableOpacity
              style={styles.submitButton}
              onPress={() => {
                void handleEmailRestore();
              }}
              disabled={isLoading}
              accessibilityRole="button"
            >
              {loadingMethod === 'email' ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.submitButtonText}>Restore with Email</Text>
              )}
            </TouchableOpacity>
          </View>
        )}

        <TouchableOpacity
          style={[styles.optionCard, method === 'code' && styles.optionCardSelected]}
          onPress={() => {
            setMethod('code');
            setError(null);
            debugTrace('account_restore', 'method_selected', { method: 'code' });
          }}
          disabled={isLoading}
          activeOpacity={0.7}
          accessibilityRole="button"
        >
          <View style={styles.optionIcon}>
            <Text style={styles.optionIconText}>#</Text>
          </View>
          <View style={styles.optionContent}>
            <Text style={styles.optionTitle}>Enter Recovery Code</Text>
            <Text style={styles.optionDescription}>
              Use the code you saved when securing your account
            </Text>
          </View>
          <Text style={styles.optionArrow}>{method === 'code' ? '⌄' : '→'}</Text>
        </TouchableOpacity>

        {method === 'code' && (
          <View style={styles.form}>
            <TextInput
              style={styles.input}
              value={recoveryCode}
              onChangeText={setRecoveryCode}
              placeholder="xxxxx-xxxxx-xxxxx-xxxxx"
              placeholderTextColor="#8A8A8A"
              autoCapitalize="characters"
              autoCorrect={false}
              editable={!isLoading}
              accessibilityLabel="Recovery code"
            />
            <TouchableOpacity
              style={styles.submitButton}
              onPress={() => {
                void handleCodeRestore();
              }}
              disabled={isLoading}
              accessibilityRole="button"
            >
              {loadingMethod === 'code' ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.submitButtonText}>Restore with Recovery Code</Text>
              )}
            </TouchableOpacity>
          </View>
        )}
      </View>

      {error && (
        <View style={styles.errorBox} accessibilityRole="alert">
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      <View style={styles.infoBox}>
        <Text style={styles.infoText}>
          Your current account stays active unless the recovery credentials are verified. On
          success, this device switches to the recovered account.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  content: {
    padding: 24,
    paddingBottom: 40,
  },
  header: {
    marginBottom: 28,
  },
  backButton: {
    alignSelf: 'flex-start',
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginLeft: -12,
    marginBottom: 16,
  },
  backButtonText: {
    fontSize: 16,
    color: '#0066CC',
    fontWeight: '600',
  },
  title: {
    fontSize: 27,
    fontWeight: '700',
    color: '#1A1A1A',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 15,
    color: '#666666',
    lineHeight: 22,
  },
  options: {
    gap: 12,
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8F9FA',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  optionCardSelected: {
    borderColor: '#0066CC',
    backgroundColor: '#F3F8FF',
  },
  optionIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#0066CC',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  optionIconText: {
    fontSize: 19,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  optionContent: {
    flex: 1,
  },
  optionTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1A1A1A',
    marginBottom: 4,
  },
  optionDescription: {
    fontSize: 12,
    color: '#666666',
    lineHeight: 17,
  },
  optionArrow: {
    fontSize: 20,
    color: '#999999',
    marginLeft: 8,
  },
  form: {
    gap: 12,
    paddingHorizontal: 4,
    paddingBottom: 8,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 9,
    paddingHorizontal: 14,
    color: '#1A1A1A',
    backgroundColor: '#FFFFFF',
    fontSize: 15,
  },
  submitButton: {
    minHeight: 48,
    borderRadius: 9,
    backgroundColor: '#0066CC',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  submitButtonText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 15,
  },
  errorBox: {
    marginTop: 16,
    padding: 14,
    borderRadius: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  errorText: {
    fontSize: 14,
    lineHeight: 20,
    color: '#B91C1C',
  },
  infoBox: {
    marginTop: 24,
    backgroundColor: '#E3F2FD',
    borderRadius: 8,
    padding: 16,
    borderLeftWidth: 4,
    borderLeftColor: '#0066CC',
  },
  infoText: {
    fontSize: 13,
    color: '#1565C0',
    lineHeight: 20,
  },
});

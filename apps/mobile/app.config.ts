import type { ExpoConfig } from 'expo/config';

type PluginDefinition = string | [string, Record<string, unknown>];

const googleIosClientIdValue: unknown = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
const googleIosClientId =
  typeof googleIosClientIdValue === 'string' ? googleIosClientIdValue : undefined;
const googleIosClientIdSuffix = '.apps.googleusercontent.com';
const plugins: PluginDefinition[] = [
  'expo-router',
  'expo-secure-store',
  [
    'expo-sqlite',
    {
      enableFTS: false,
    },
  ],
  [
    'react-native-nfc-manager',
    {
      nfcPermission:
        'TapSync reads and writes NFC cards to program and scan digital business cards.',
    },
  ],
];

if (googleIosClientId) {
  if (!googleIosClientId.endsWith(googleIosClientIdSuffix)) {
    throw new Error('EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID must be a Google OAuth client ID.');
  }

  const iosUrlScheme = `com.googleusercontent.apps.${googleIosClientId.slice(
    0,
    -googleIosClientIdSuffix.length,
  )}`;
  // TODO: Add Google Sign-In when package is installed
  // plugins.push(['@react-native-google-signin/google-signin', { iosUrlScheme }]);
}

const config: ExpoConfig = {
  name: 'TapSync',
  slug: 'tapsync',
  owner: 'maurc',
  version: '1.0.0',
  orientation: 'portrait',
  platforms: ['ios', 'android'],

  // Custom URL scheme for deep links: tapsync://c/{publicId}
  scheme: 'tapsync',

  icon: './assets/icon.png',
  splash: {
    image: './assets/splash.png',
    resizeMode: 'contain',
    backgroundColor: '#ffffff',
  },

  ios: {
    supportsTablet: false,
    bundleIdentifier: 'app.tapsync.mobile',
    infoPlist: {
      // Required for CoreNFC tag reading
      NFCReaderUsageDescription:
        'TapSync reads and writes NFC cards to program and scan digital business cards.',
    },
    entitlements: {
      // NFC Tag Reading entitlement
      'com.apple.developer.nfc.readersession.formats': ['NDEF'],
    },
  },

  android: {
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-icon.png',
      backgroundColor: '#ffffff',
    },
    package: 'app.tapsync.mobile',
    permissions: ['android.permission.NFC'],
  },

  plugins,

  experiments: {
    typedRoutes: false,
  },

  extra: {
    router: {
      origin: false,
    },
    eas: {
      projectId: 'a23962d8-acc0-47b8-9c3b-c653d78b5747',
    },
  },
};

export default config;
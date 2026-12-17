import React, { lazy, Suspense } from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  TurboModuleRegistry,
  useColorScheme,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSettingsStore } from '../../store/settingsStore';
import { getColors } from '../../theme/colors';

/**
 * MapLibre is native code: it is missing from Expo Go and has no web version,
 * and importing it there throws. Check for its native module first and load
 * the map screen only when it exists.
 */
function isNativeMapAvailable(): boolean {
  // The store screenshot script's web build has a stand-in map (see metro.config.js)
  if (Platform.OS === 'web') return process.env.EXPO_PUBLIC_WEB_MAP_SHIM === '1';
  try {
    return TurboModuleRegistry.get('MLRNMapViewModule') != null;
  } catch {
    return false;
  }
}

const NATIVE_MAP_AVAILABLE = isNativeMapAvailable();
const WeatherMapScreen = lazy(() => import('../../components/map/WeatherMapScreen'));

export default function MapTab() {
  const systemScheme = useColorScheme();
  const themeOverride = useSettingsStore((s) => s.themeOverride);
  const colors = getColors(themeOverride, systemScheme);

  if (!NATIVE_MAP_AVAILABLE) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <MaterialCommunityIcons name="map-outline" size={64} color={colors.textSecondary} />
        <Text style={[styles.title, { color: colors.textPrimary }]}>Map needs a development build</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          {Platform.OS === 'web'
            ? 'The weather map uses native map rendering and is not available on the web.'
            : 'The weather map uses native code that Expo Go does not include. Run the app with "npx expo run:android" or "npx expo run:ios", or install a release build.'}
        </Text>
      </View>
    );
  }

  return (
    <Suspense
      fallback={
        <View style={[styles.centered, { backgroundColor: colors.background }]}>
          <ActivityIndicator color={colors.tabBarActive} />
        </View>
      }
    >
      <WeatherMapScreen />
    </Suspense>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 14,
  },
  title: { fontSize: 20, fontWeight: '600', textAlign: 'center' },
  body: { fontSize: 14, textAlign: 'center', lineHeight: 21 },
});

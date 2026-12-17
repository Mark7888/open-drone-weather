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
import { useTranslation } from '../../lib/i18n';

/**
 * MapLibre is native code: it is missing from Expo Go and has no web version,
 * and importing it there throws. Check for its native module first and load
 * the map screen only when it exists.
 */
function isNativeMapAvailable(): boolean {
  if (Platform.OS === 'web') return false;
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
  const { t } = useTranslation();

  if (!NATIVE_MAP_AVAILABLE) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <MaterialCommunityIcons name="map-outline" size={64} color={colors.textSecondary} />
        <Text style={[styles.title, { color: colors.textPrimary }]}>{t('map.needsDevBuildTitle')}</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          {Platform.OS === 'web' ? t('map.needsDevBuildWeb') : t('map.needsDevBuildNative')}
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

import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Switch,
  ScrollView,
  Alert,
  Linking,
} from 'react-native';
import { useColorScheme } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSettingsStore } from '../../store/settingsStore';
import { useWeatherStore } from '../../store/weatherStore';
import { getColors } from '../../theme/colors';
import { clearAllCache, getCacheInfo } from '../../lib/cache/weatherCache';
import { gridLoader } from '../../lib/map/gridService';
import { formatCacheTime } from '../../lib/utils/time';
import { distanceLabel, temperatureLabel, windLabel } from '../../lib/utils/units';
import { ThemeOverride, TemperatureUnit, WindUnit, DistanceUnit } from '../../types';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { languageName, useTranslation } from '../../lib/i18n';

export default function SettingsScreen() {
  const systemScheme = useColorScheme();
  const {
    themeOverride,
    goldenHourEnabled,
    nightFlyingEnabled,
    hideDronePresets,
    units,
    setThemeOverride,
    setGoldenHourEnabled,
    setNightFlyingEnabled,
    setHideDronePresets,
    setTemperatureUnit,
    setWindUnit,
    setDistanceUnit,
  } = useSettingsStore();
  const colors = getColors(themeOverride, systemScheme);
  const lastFetched = useWeatherStore((s) => s.lastFetched);
  const { t, language } = useTranslation();
  const router = useRouter();

  const [cacheInfo, setCacheInfo] = useState<{ lastUpdated: number | null; fileCount: number }>({ lastUpdated: null, fileCount: 0 });

  useEffect(() => {
    const info = getCacheInfo();
    setCacheInfo(info);
  }, []);

  async function handleClearCache() {
    Alert.alert(
      t('settings.clearCache'),
      t('settings.clearCacheMessage'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('settings.clear'),
          style: 'destructive',
          onPress: () => {
            clearAllCache();
            useWeatherStore.setState({ data: null, lastFetched: null });
            gridLoader.clearMemory();
            const info = getCacheInfo();
            setCacheInfo(info);
            Alert.alert(t('common.done'), t('settings.cacheCleared'));
          },
        },
      ]
    );
  }

  const appVersion = Constants.expoConfig?.version ?? '1.0.0';

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.titleBar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <Text style={[styles.screenTitle, { color: colors.textPrimary }]}>{t('settings.title')}</Text>
      </View>

      <ScrollView>
        {/* DISPLAY */}
        <SectionHeader label={t('settings.display')} colors={colors} />

        <TouchableOpacity
          style={[styles.settingRow, { borderBottomColor: colors.border }]}
          onPress={() => router.push('/language')}
        >
          <MaterialCommunityIcons name="translate" size={18} color={colors.textSecondary} style={styles.rowIcon} />
          <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>{t('settings.language')}</Text>
          <Text style={[styles.infoValue, { color: colors.textSecondary }]}>{languageName(language)}</Text>
          <MaterialCommunityIcons name="chevron-right" size={20} color={colors.textSecondary} />
        </TouchableOpacity>

        <SettingRow
          label={t('settings.theme')}
          colors={colors}
        >
          <SegmentedControl
            options={[
              { label: t('settings.themeSystem'), value: 'system' },
              { label: t('settings.themeLight'), value: 'light' },
              { label: t('settings.themeDark'), value: 'dark' },
            ]}
            selected={themeOverride}
            onChange={(v) => setThemeOverride(v as ThemeOverride)}
            colors={colors}
          />
        </SettingRow>

        <View style={[styles.settingRow, { borderBottomColor: colors.border }]}>
          <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>{t('settings.goldenHour')}</Text>
          <Switch
            value={goldenHourEnabled}
            onValueChange={setGoldenHourEnabled}
            trackColor={{ true: colors.tabBarActive }}
          />
        </View>

        <View style={[styles.settingRow, { borderBottomColor: colors.border }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>{t('settings.nightFlying')}</Text>
            <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 2 }}>
              {t('settings.nightFlyingHint')}
            </Text>
          </View>
          <Switch
            value={nightFlyingEnabled}
            onValueChange={setNightFlyingEnabled}
            trackColor={{ true: colors.tabBarActive }}
          />
        </View>

        <View style={[styles.settingRow, { borderBottomColor: colors.border }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>{t('settings.hidePresets')}</Text>
            <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 2 }}>
              {t('settings.hidePresetsHint')}
            </Text>
          </View>
          <Switch
            value={hideDronePresets}
            onValueChange={setHideDronePresets}
            trackColor={{ true: colors.tabBarActive }}
          />
        </View>

        {/* UNITS */}
        <SectionHeader label={t('settings.units')} colors={colors} />

        <SettingRow label={t('settings.temperature')} colors={colors}>
          <SegmentedControl
            options={[
              { label: temperatureLabel('C'), value: 'C' },
              { label: temperatureLabel('F'), value: 'F' },
            ]}
            selected={units.temperature}
            onChange={(v) => setTemperatureUnit(v as TemperatureUnit)}
            colors={colors}
          />
        </SettingRow>

        <SettingRow label={t('settings.windSpeed')} colors={colors}>
          <SegmentedControl
            options={[
              { label: windLabel('kmh'), value: 'kmh' },
              { label: windLabel('ms'), value: 'ms' },
              { label: windLabel('mph'), value: 'mph' },
            ]}
            selected={units.wind}
            onChange={(v) => setWindUnit(v as WindUnit)}
            colors={colors}
          />
        </SettingRow>

        <SettingRow label={t('settings.distance')} colors={colors}>
          <SegmentedControl
            options={[
              { label: distanceLabel('km'), value: 'km' },
              { label: distanceLabel('mi'), value: 'mi' },
            ]}
            selected={units.distance}
            onChange={(v) => setDistanceUnit(v as DistanceUnit)}
            colors={colors}
          />
        </SettingRow>

        {/* DATA & CACHE */}
        <SectionHeader label={t('settings.dataCache')} colors={colors} />

        <View style={[styles.infoRow, { borderBottomColor: colors.border }]}>
          <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>{t('settings.cacheStatus')}</Text>
          <Text style={[styles.infoValue, { color: colors.textSecondary }]}>
            {cacheInfo.lastUpdated
              ? t('settings.cacheUpdated', { time: formatCacheTime(cacheInfo.lastUpdated) })
              : t('settings.noCache')}
          </Text>
        </View>

        <TouchableOpacity
          style={[styles.actionRow, { borderBottomColor: colors.border }]}
          onPress={handleClearCache}
        >
          <MaterialCommunityIcons name="delete-sweep-outline" size={18} color="#F44336" />
          <Text style={[styles.actionLabel, { color: '#F44336' }]}>{t('settings.clearCache')}</Text>
        </TouchableOpacity>

        {/* ABOUT */}
        <SectionHeader label={t('settings.about')} colors={colors} />

        <View style={[styles.infoRow, { borderBottomColor: colors.border }]}>
          <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>{t('settings.version')}</Text>
          <Text style={[styles.infoValue, { color: colors.textSecondary }]}>{appVersion}</Text>
        </View>

        <TouchableOpacity
          style={[styles.actionRow, { borderBottomColor: colors.border }]}
          onPress={() => Linking.openURL('https://buymeacoffee.com/Mark7888')}
        >
          <MaterialCommunityIcons name="coffee" size={16} color={colors.tabBarActive} />
          <Text style={[styles.actionLabel, { color: colors.tabBarActive }]}>
            {t('settings.support')}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionRow, { borderBottomColor: colors.border }]}
          onPress={() => Linking.openURL('https://github.com/Mark7888/open-drone-weather')}
        >
          <MaterialCommunityIcons name="github" size={16} color={colors.tabBarActive} />
          <Text style={[styles.actionLabel, { color: colors.tabBarActive }]}>
            {t('settings.source')}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionRow, { borderBottomColor: colors.border }]}
          onPress={() => Linking.openURL('https://open-meteo.com/')}
        >
          <MaterialCommunityIcons name="open-in-new" size={16} color={colors.tabBarActive} />
          <Text style={[styles.actionLabel, { color: colors.tabBarActive }]}>
            {t('settings.dataBy')}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

function SectionHeader({ label, colors }: { label: string; colors: any }) {
  return (
    <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>{label}</Text>
  );
}

function SettingRow({ label, children, colors }: { label: string; children: React.ReactNode; colors: any }) {
  return (
    <View style={[styles.settingRow, { borderBottomColor: colors.border }]}>
      <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>{label}</Text>
      {children}
    </View>
  );
}

function SegmentedControl<T extends string>({
  options,
  selected,
  onChange,
  colors,
}: {
  options: { label: string; value: T }[];
  selected: T;
  onChange: (v: T) => void;
  colors: any;
}) {
  return (
    <View style={[styles.segmented, { borderColor: colors.border }]}>
      {options.map((opt, i) => (
        <TouchableOpacity
          key={opt.value}
          style={[
            styles.segmentItem,
            i < options.length - 1 && { borderRightWidth: 1, borderRightColor: colors.border },
            selected === opt.value && { backgroundColor: colors.tabBarActive },
          ]}
          onPress={() => onChange(opt.value)}
        >
          <Text
            style={[
              styles.segmentText,
              { color: selected === opt.value ? '#FFFFFF' : colors.textSecondary },
            ]}
          >
            {opt.label}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  titleBar: {
    paddingTop: 48,
    paddingBottom: 12,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
  },
  screenTitle: { fontSize: 20, fontWeight: '700' },
  sectionHeader: {
    fontSize: 12,
    fontWeight: '600',
    paddingHorizontal: 16,
    paddingVertical: 8,
    paddingTop: 20,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  settingLabel: { fontSize: 14, flex: 1 },
  rowIcon: { marginRight: 10 },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  infoValue: { fontSize: 13 },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  actionLabel: { fontSize: 14 },
  segmented: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 7,
    overflow: 'hidden',
  },
  segmentItem: {
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  segmentText: { fontSize: 12, fontWeight: '500' },
});

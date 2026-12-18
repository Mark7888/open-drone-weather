import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  ActivityIndicator,
  type NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useColorScheme,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  Camera,
  type CameraRef,
  Map,
  type MapRef,
  type ViewState,
  type ViewStateChangeEvent,
} from '@maplibre/maplibre-react-native';
import { useDroneStore } from '../../store/droneStore';
import { useLocationStore } from '../../store/locationStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useWeatherStore } from '../../store/weatherStore';
import { type ColorTheme, darkColors, getColors } from '../../theme/colors';
import { buildGridFeatures, ScoreCache } from '../../lib/map/features';
import { type Bounds, selectGrid } from '../../lib/map/grid';
import type { GridLoadError, GridLoaderStatus, GridPauseReason } from '../../lib/map/gridLoader';
import { gridLoader } from '../../lib/map/gridService';
import {
  cellOpacity,
  getWeatherLayer,
  layerLegend,
  layerUnit,
  type MapMode,
  scoreLegend,
  WEATHER_LAYERS,
  type WeatherLayerId,
} from '../../lib/map/layers';
import { addDaysToDateString, nowAtOffset } from '../../lib/utils/time';
import { HourSlider } from './HourSlider';
import { MapLegend } from './MapLegend';
import { GridOverlay, LocationMarker } from './MapOverlays';
import { TFunction, useTranslation } from '../../lib/i18n';

// OpenFreeMap: free vector basemaps without an API key (OpenMapTiles schema, OpenStreetMap data)
const LIGHT_STYLE = 'https://tiles.openfreemap.org/styles/positron';
const DARK_STYLE = 'https://tiles.openfreemap.org/styles/dark';

const INITIAL_ZOOM = 9;
const MIN_ZOOM = 4;
const MAX_ZOOM = 13;
/** Dates offered: today and the next 13 days. */
const MAP_DAYS = 14;
/** Each request also loads this many following days, at no extra API cost. */
const PREFETCH_DAYS = 2;
/** Wait for the map to settle before loading a new view. */
const REGION_DEBOUNCE_MS = 250;

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const EMPTY_GEOJSON = JSON.stringify({ type: 'FeatureCollection', features: [] });

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

interface Region {
  bounds: Bounds;
  zoom: number;
}

function toRegion(state: ViewState): Region {
  const [west, south, east, north] = state.bounds;
  return { bounds: { west, south, east, north }, zoom: state.zoom };
}

function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'GMT';
  } catch {
    return 'GMT';
  }
}

function dateChipLabel(date: string, index: number, t: TFunction): string {
  if (index === 0) return t('common.today');
  const [y, m, d] = date.split('-').map(Number);
  return `${t(`common.weekdays.${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}`)} ${d}`;
}

function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mmss = `${String(m).padStart(h > 0 ? 2 : 1, '0')}:${String(s).padStart(2, '0')}`;
  return h > 0 ? `${h}:${mmss}` : mmss;
}

export default function WeatherMapScreen() {
  const router = useRouter();
  const systemScheme = useColorScheme();
  const themeOverride = useSettingsStore((s) => s.themeOverride);
  const units = useSettingsStore((s) => s.units);
  const nightFlyingEnabled = useSettingsStore((s) => s.nightFlyingEnabled);
  const hideDronePresets = useSettingsStore((s) => s.hideDronePresets);
  const colors = getColors(themeOverride, systemScheme);
  const dark = colors === darkColors;
  const { t, language } = useTranslation();

  const activeLocation = useLocationStore((s) => s.active);
  const weatherData = useWeatherStore((s) => s.data);
  const weatherLoading = useWeatherStore((s) => s.isLoading);
  const profiles = useDroneStore((s) => s.profiles);
  const activeDroneId = useDroneStore((s) => s.activeDroneId);
  const setActiveDrone = useDroneStore((s) => s.setActiveDrone);
  const activeDrone = profiles.find((p) => p.id === activeDroneId) ?? profiles[0];
  const visibleProfiles = hideDronePresets ? profiles.filter((p) => !p.isPreset) : profiles;

  const [mode, setMode] = useState<MapMode>('weather');
  const [layerId, setLayerId] = useState<WeatherLayerId>('temperature');
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedHour, setSelectedHour] = useState<number | null>(null);
  const [region, setRegion] = useState<Region | null>(null);
  const [focused, setFocused] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [styleFailed, setStyleFailed] = useState(false);
  const [mapKey, setMapKey] = useState(0);
  const [scoreCache] = useState(() => new ScoreCache());

  const mapRef = useRef<MapRef>(null);
  const cameraRef = useRef<CameraRef>(null);
  const regionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const centeredOn = useRef<string | null>(null);

  const snapshot = useSyncExternalStore(gridLoader.subscribe, gridLoader.getSnapshot);

  const lat = activeLocation?.lat ?? 0;
  const lon = activeLocation?.lon ?? 0;
  // The GPS entry sits at 0,0 until a position arrives
  const hasCoords = !!activeLocation && (lat !== 0 || lon !== 0);

  // ── Time ───────────────────────────────────────────────────────────────
  // Every cell is requested in one time zone, so the whole map shows the same
  // instant: the forecast location's zone (from its forecast), else the device's.
  const forecast =
    weatherData &&
    hasCoords &&
    Math.abs(weatherData.location.lat - lat) < 0.01 &&
    Math.abs(weatherData.location.lon - lon) < 0.01
      ? weatherData
      : null;
  const deviceZone = useMemo(deviceTimeZone, []);
  const timezone = forecast?.timezone ?? deviceZone;
  const utcOffset =
    (forecast?.timezone ? forecast.utcOffsetSeconds : undefined) ??
    gridLoader.getUtcOffset(timezone) ??
    (timezone === deviceZone ? -new Date(nowMs).getTimezoneOffset() * 60 : 0);
  // A forecast for a new location is on its way: wait for its time zone
  const waitingForTimeZone = !forecast?.timezone && weatherLoading;

  const { date: today, hour: nowHour } = nowAtOffset(utcOffset, nowMs);
  const dates = useMemo(
    () => Array.from({ length: MAP_DAYS }, (_, i) => addDaysToDateString(today, i)),
    [today]
  );
  const lastDate = dates[dates.length - 1];
  const date = selectedDate && selectedDate >= today && selectedDate <= lastDate ? selectedDate : today;
  const isToday = date === today;
  // Today starts at the current hour and never shows a past one; other days start at noon
  const hour = isToday ? Math.max(selectedHour ?? nowHour, nowHour) : (selectedHour ?? 12);

  // ── Focus & clock ──────────────────────────────────────────────────────
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      setNowMs(Date.now());
      return () => setFocused(false);
    }, [])
  );

  useEffect(() => {
    if (!focused) return;
    const id = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(id);
  }, [focused]);

  // ── Camera ─────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!hasCoords) {
      centeredOn.current = null;
      return;
    }
    const key = `${lat},${lon}`;
    // The first position comes from the camera's initialViewState
    if (centeredOn.current !== null && centeredOn.current !== key) {
      cameraRef.current?.flyTo({ center: [lon, lat], zoom: INITIAL_ZOOM, duration: 1200 });
    }
    centeredOn.current = key;
  }, [hasCoords, lat, lon]);

  const recenter = useCallback(() => {
    cameraRef.current?.easeTo({ center: [lon, lat], duration: 800 });
  }, [lat, lon]);

  const onRegionDidChange = useCallback((event: NativeSyntheticEvent<ViewStateChangeEvent>) => {
    const next = toRegion(event.nativeEvent);
    if (regionTimer.current) clearTimeout(regionTimer.current);
    regionTimer.current = setTimeout(() => setRegion(next), REGION_DEBOUNCE_MS);
  }, []);

  useEffect(
    () => () => {
      if (regionTimer.current) clearTimeout(regionTimer.current);
    },
    []
  );

  const onMapLoaded = useCallback(() => {
    setStyleFailed(false);
    // In case no region change arrives for the initial camera position
    mapRef.current
      ?.getViewState()
      .then((state) => setRegion((current) => current ?? toRegion(state)))
      .catch(() => {});
  }, []);

  // ── Grid data ──────────────────────────────────────────────────────────
  const selection = useMemo(() => (region ? selectGrid(region.bounds, region.zoom) : null), [region]);

  useEffect(() => {
    // Only load while the tab is visible, and in the right time zone
    if (!focused || !selection || waitingForTimeZone) return;
    const end = addDaysToDateString(date, PREFETCH_DAYS);
    gridLoader.request({
      timezone,
      today,
      date,
      endDate: end < lastDate ? end : lastDate,
      points: selection.points,
    });
  }, [focused, selection, waitingForTimeZone, timezone, today, date, lastDate]);

  const layer = getWeatherLayer(layerId);
  const geojson = useMemo(() => {
    if (!selection) return EMPTY_GEOJSON;
    return JSON.stringify(
      buildGridFeatures({
        selection,
        getDay: (point) => gridLoader.getDay(timezone, date, point),
        date,
        hour,
        mode,
        layer,
        dark,
        units,
        drone: activeDrone,
        nightFlyingEnabled,
        scores: scoreCache,
      })
    );
    // snapshot.version: rebuild whenever the loader has new data; language: cell labels use its unit symbols
  }, [
    language,
    selection,
    snapshot.version,
    timezone,
    date,
    hour,
    mode,
    layer,
    dark,
    units,
    activeDrone,
    nightFlyingEnabled,
    scoreCache,
  ]);

  const locationName =
    activeLocation?.customName ??
    (activeLocation?.isGPS ? t('location.myLocation') : activeLocation?.placeName) ??
    t('common.selectLocation');

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <TouchableOpacity style={styles.locationRow} onPress={() => router.push('/location-search')}>
          <MaterialCommunityIcons name="map-marker" size={18} color={colors.tabBarActive} />
          <View style={styles.locationText}>
            <Text style={[styles.locationPrimary, { color: colors.textPrimary }]} numberOfLines={1}>
              {locationName}
            </Text>
            {activeLocation?.customName ? (
              <Text style={[styles.locationSecondary, { color: colors.textSecondary }]} numberOfLines={1}>
                {activeLocation.placeName}
              </Text>
            ) : null}
          </View>
          <MaterialCommunityIcons name="chevron-right" size={20} color={colors.textSecondary} />
        </TouchableOpacity>
        <ModeSwitch mode={mode} onChange={setMode} colors={colors} t={t} />
      </View>

      {/* Map */}
      <View style={styles.mapArea}>
        {hasCoords ? (
          <Map
            key={mapKey}
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            mapStyle={dark ? DARK_STYLE : LIGHT_STYLE}
            touchRotate={false}
            touchPitch={false}
            compass={false}
            logo={false}
            attribution
            attributionPosition={{ bottom: 8, left: 8 }}
            onRegionDidChange={onRegionDidChange}
            onDidFinishLoadingMap={onMapLoaded}
            onDidFailLoadingMap={() => setStyleFailed(true)}
          >
            <Camera
              ref={cameraRef}
              initialViewState={{ center: [lon, lat], zoom: INITIAL_ZOOM }}
              minZoom={MIN_ZOOM}
              maxZoom={MAX_ZOOM}
            />
            <GridOverlay data={geojson} dark={dark} />
            <LocationMarker lat={lat} lon={lon} color={colors.tabBarActive} />
          </Map>
        ) : (
          <View style={styles.placeholder}>
            <MaterialCommunityIcons name="map-search-outline" size={48} color={colors.textSecondary} />
            <Text style={[styles.placeholderText, { color: colors.textSecondary }]}>
              {t('map.chooseLocationHint')}
            </Text>
            <TouchableOpacity
              style={[styles.placeholderButton, { backgroundColor: colors.tabBarActive }]}
              onPress={() => router.push('/location-search')}
            >
              <Text style={styles.placeholderButtonText}>{t('map.chooseLocation')}</Text>
            </TouchableOpacity>
          </View>
        )}

        {hasCoords && (
          <View style={styles.statusArea} pointerEvents="box-none">
            {styleFailed ? (
              <StatusChip
                icon="map-marker-alert-outline"
                text={t('map.baseMapFailed')}
                actionLabel={t('common.retry')}
                onAction={() => {
                  setStyleFailed(false);
                  setMapKey((k) => k + 1);
                }}
                colors={colors}
              />
            ) : (
              <LoaderStatus
                status={snapshot.status}
                truncated={!!selection?.truncated}
                focused={focused}
                onRetry={() => gridLoader.retry()}
                colors={colors}
              />
            )}
          </View>
        )}

        {hasCoords && (
          <TouchableOpacity
            style={[styles.recenter, { backgroundColor: colors.surface, borderColor: colors.border }]}
            onPress={recenter}
            accessibilityLabel={t('map.recenter')}
          >
            <MaterialCommunityIcons name="crosshairs-gps" size={22} color={colors.tabBarActive} />
          </TouchableOpacity>
        )}
      </View>

      {/* Controls */}
      <View style={[styles.panel, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
        {mode === 'weather' ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {WEATHER_LAYERS.map((l) => (
              <Chip key={l.id} label={t(`map.layers.${l.id}`)} active={l.id === layerId} onPress={() => setLayerId(l.id)} colors={colors} />
            ))}
          </ScrollView>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {visibleProfiles.map((p) => (
              <Chip
                key={p.id}
                icon="quadcopter"
                label={p.name}
                active={p.id === activeDrone?.id}
                onPress={() => setActiveDrone(p.id)}
                colors={colors}
              />
            ))}
          </ScrollView>
        )}

        <View style={styles.legend}>
          {mode === 'weather' ? (
            <MapLegend
              entries={layerLegend(layer, units, dark)}
              unit={layerUnit(layer, units)}
              opacity={cellOpacity(dark)}
              colors={colors}
            />
          ) : activeDrone ? (
            <MapLegend entries={scoreLegend()} opacity={cellOpacity(dark)} colors={colors} />
          ) : (
            <Text style={[styles.hint, { color: colors.textSecondary }]}>
              {t('map.addDroneHint')}
            </Text>
          )}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {dates.map((d, i) => (
            <Chip
              key={d}
              label={dateChipLabel(d, i, t)}
              active={d === date}
              onPress={() => setSelectedDate(d)}
              colors={colors}
            />
          ))}
        </ScrollView>

        <View style={styles.slider}>
          <HourSlider
            hour={hour}
            nowHour={isToday ? nowHour : undefined}
            onChange={setSelectedHour}
            colors={colors}
          />
        </View>
      </View>
    </View>
  );
}

// ── Small components ─────────────────────────────────────────────────────

function ModeSwitch({
  mode,
  onChange,
  colors,
  t,
}: {
  mode: MapMode;
  onChange: (mode: MapMode) => void;
  colors: ColorTheme;
  t: TFunction;
}) {
  const options: { value: MapMode; label: string; icon: IconName }[] = [
    { value: 'weather', label: t('map.modeWeather'), icon: 'weather-partly-cloudy' },
    { value: 'score', label: t('map.modeScore'), icon: 'quadcopter' },
  ];
  return (
    <View style={[styles.modeSwitch, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}>
      {options.map((option) => {
        const active = option.value === mode;
        return (
          <TouchableOpacity
            key={option.value}
            style={[styles.modeOption, active && { backgroundColor: colors.tabBarActive }]}
            onPress={() => onChange(option.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
          >
            <MaterialCommunityIcons name={option.icon} size={16} color={active ? '#FFFFFF' : colors.textSecondary} />
            <Text style={[styles.modeLabel, { color: active ? '#FFFFFF' : colors.textPrimary }]}>{option.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function Chip({
  label,
  icon,
  active,
  onPress,
  colors,
}: {
  label: string;
  icon?: IconName;
  active: boolean;
  onPress: () => void;
  colors: ColorTheme;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[
        styles.chip,
        {
          backgroundColor: active ? colors.tabBarActive : colors.surfaceElevated,
          borderColor: active ? colors.tabBarActive : colors.border,
        },
      ]}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
    >
      {icon ? <MaterialCommunityIcons name={icon} size={14} color={active ? '#FFFFFF' : colors.textSecondary} /> : null}
      <Text style={[styles.chipText, { color: active ? '#FFFFFF' : colors.textPrimary }]} numberOfLines={1}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

function StatusChip({
  icon,
  busy,
  text,
  actionLabel,
  onAction,
  colors,
}: {
  icon?: IconName;
  busy?: boolean;
  text: string;
  actionLabel?: string;
  onAction?: () => void;
  colors: ColorTheme;
}) {
  return (
    <View style={[styles.statusChip, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      {busy ? (
        <ActivityIndicator size="small" color={colors.tabBarActive} />
      ) : icon ? (
        <MaterialCommunityIcons name={icon} size={16} color={colors.textSecondary} />
      ) : null}
      <Text style={[styles.statusText, { color: colors.textPrimary }]} numberOfLines={2}>
        {text}
      </Text>
      {actionLabel && onAction ? (
        <TouchableOpacity onPress={onAction} hitSlop={8}>
          <Text style={[styles.statusAction, { color: colors.tabBarActive }]}>{actionLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

/** Why the map couldn't load, in the user's language (the API's own reason stays as it sent it). */
function describeLoadError(error: GridLoadError, t: TFunction): string {
  switch (error.code) {
    case 'http':
      return error.reason || t('map.status.httpError', { status: error.status });
    case 'badResponse':
      return t('map.status.badResponse');
    case 'network':
      return t('map.status.network');
    case 'unknown':
      return t('map.status.gridFailed');
  }
}

/** Translation keys of the reasons a load can pause. */
const PAUSE_TEXT: Record<GridPauseReason, string> = {
  budget: 'map.status.pauseBudget',
  minute: 'map.status.pauseMinute',
  hour: 'map.status.pauseHour',
  day: 'map.status.pauseDay',
};

function LoaderStatus({
  status,
  truncated,
  focused,
  onRetry,
  colors,
}: {
  status: GridLoaderStatus;
  truncated: boolean;
  focused: boolean;
  onRetry: () => void;
  colors: ColorTheme;
}) {
  const { t } = useTranslation();
  // Tick once a second while a pause counts down
  const [, setTick] = useState(0);
  const paused = status.kind === 'paused';
  useEffect(() => {
    if (!paused || !focused) return;
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [paused, focused]);

  switch (status.kind) {
    case 'loading':
      return <StatusChip busy text={t('map.status.loading', { remaining: status.remaining })} colors={colors} />;
    case 'paused':
      return (
        <StatusChip
          icon="timer-sand"
          text={t('map.status.paused', {
            reason: t(PAUSE_TEXT[status.reason]),
            time: formatCountdown(status.retryAt - Date.now()),
          })}
          colors={colors}
        />
      );
    case 'error':
      return (
        <StatusChip
          icon="cloud-alert"
          text={t('map.status.loadFailed', { message: describeLoadError(status.error, t) })}
          actionLabel={t('common.retry')}
          onAction={onRetry}
          colors={colors}
        />
      );
    case 'idle':
      return truncated ? (
        <StatusChip icon="magnify-plus-outline" text={t('map.status.zoomIn')} colors={colors} />
      ) : null;
  }
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingTop: 48,
    paddingBottom: 10,
    borderBottomWidth: 1,
    elevation: 2,
    shadowOpacity: 0.05,
    shadowRadius: 4,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
  },
  locationText: { flex: 1 },
  locationPrimary: { fontSize: 15, fontWeight: '600' },
  locationSecondary: { fontSize: 12, marginTop: 1 },
  modeSwitch: {
    flexDirection: 'row',
    marginHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    padding: 2,
  },
  modeOption: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 7,
    borderRadius: 6,
  },
  modeLabel: { fontSize: 13, fontWeight: '600' },
  mapArea: { flex: 1, overflow: 'hidden' },
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 14,
  },
  placeholderText: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  placeholderButton: { paddingHorizontal: 24, paddingVertical: 10, borderRadius: 8 },
  placeholderButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  statusArea: {
    position: 'absolute',
    top: 10,
    left: 12,
    right: 12,
    alignItems: 'center',
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    maxWidth: '100%',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  statusText: { flexShrink: 1, fontSize: 12 },
  statusAction: { fontSize: 12, fontWeight: '700' },
  recenter: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  panel: {
    borderTopWidth: 1,
    paddingTop: 10,
    paddingBottom: 12,
    gap: 10,
  },
  chipRow: { paddingHorizontal: 16, gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
  },
  chipText: { fontSize: 13, fontWeight: '500' },
  legend: { paddingHorizontal: 16, minHeight: 26, justifyContent: 'center' },
  hint: { fontSize: 12 },
  slider: { paddingHorizontal: 16 },
});

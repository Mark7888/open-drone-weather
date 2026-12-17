import React, { useCallback, useRef } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import type { ColorTheme } from '../../theme/colors';
import { useTranslation } from '../../lib/i18n';

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const TICKS = [0, 6, 12, 18];

export function formatHour(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

interface HourSliderProps {
  hour: number;
  /**
   * The current hour when today is shown: earlier hours are dimmed and cannot
   * be selected. Undefined for other days.
   */
  nowHour?: number;
  onChange: (hour: number) => void;
  colors: ColorTheme;
}

/** 24 hour steps; drag or tap along the track to pick one. */
export function HourSlider({ hour, nowHour, onChange, colors }: HourSliderProps) {
  const { t } = useTranslation();
  const minHour = nowHour ?? 0;
  const trackWidth = useRef(0);
  // Gesture callbacks read the latest values without being recreated on every hour change
  const latest = useRef({ hour, minHour, onChange });
  latest.current = { hour, minHour, onChange };

  const pick = useCallback((x: number) => {
    const width = trackWidth.current;
    if (width <= 0) return;
    const { hour: current, minHour: min, onChange: change } = latest.current;
    const next = Math.min(23, Math.max(min, Math.floor((x / width) * 24)));
    if (next !== current) change(next);
  }, []);

  const pan = usePanGesture({
    minDistance: 0,
    runOnJS: true,
    hitSlop: { top: 12, bottom: 12 },
    onBegin: (e) => pick(e.x),
    onUpdate: (e) => pick(e.x),
  });

  const step = (delta: number) => {
    const next = Math.min(23, Math.max(minHour, hour + delta));
    if (next !== hour) onChange(next);
  };

  return (
    <View>
      <View style={styles.header}>
        <Text style={[styles.hourText, { color: colors.textPrimary }]}>{formatHour(hour)}</Text>
        {nowHour !== undefined && hour !== nowHour && (
          <TouchableOpacity onPress={() => onChange(nowHour)} hitSlop={8}>
            <Text style={[styles.nowText, { color: colors.tabBarActive }]}>{t('common.now')}</Text>
          </TouchableOpacity>
        )}
      </View>

      <GestureDetector gesture={pan}>
        <View
          style={styles.track}
          onLayout={(e) => {
            trackWidth.current = e.nativeEvent.layout.width;
          }}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={t('map.hour')}
          accessibilityValue={{ text: formatHour(hour) }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
        >
          {HOURS.map((h) => {
            const past = h < minHour;
            const selected = h === hour;
            return (
              <View
                key={h}
                style={[
                  styles.segment,
                  selected && styles.segmentSelected,
                  {
                    backgroundColor: selected ? colors.tabBarActive : past ? colors.noDataFill : colors.border,
                    opacity: past ? 0.4 : 1,
                  },
                ]}
              />
            );
          })}
        </View>
      </GestureDetector>

      <View style={styles.ticks}>
        {TICKS.map((h) => (
          <Text key={h} style={[styles.tick, { color: colors.textSecondary }]}>
            {formatHour(h)}
          </Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  hourText: { fontSize: 15, fontWeight: '600' },
  nowText: { fontSize: 13, fontWeight: '600' },
  track: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 24,
    gap: 2,
  },
  segment: { flex: 1, height: 12, borderRadius: 2 },
  segmentSelected: { height: 24, borderRadius: 3 },
  ticks: { flexDirection: 'row', marginTop: 4 },
  tick: { flex: 1, fontSize: 10 },
});

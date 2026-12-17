import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { LegendEntry } from '../../lib/map/layers';
import type { ColorTheme } from '../../theme/colors';

interface MapLegendProps {
  entries: LegendEntry[];
  /** Unit shown before the scale, e.g. "km/h". */
  unit?: string;
  /** Opacity of the cells on the map, so the swatches look like the map. */
  opacity: number;
  colors: ColorTheme;
}

/** Colour swatches with the value (or score band) each one starts at. */
export function MapLegend({ entries, unit, opacity, colors }: MapLegendProps) {
  return (
    <View style={styles.row}>
      {unit ? <Text style={[styles.unit, { color: colors.textSecondary }]}>{unit}</Text> : null}
      <View style={styles.scale}>
        <View style={styles.swatches}>
          {entries.map((entry, i) => (
            <View key={i} style={[styles.swatch, { backgroundColor: entry.color, opacity }]} />
          ))}
        </View>
        <View style={styles.labels}>
          {entries.map((entry, i) => (
            <Text
              key={i}
              style={[styles.label, { color: colors.textSecondary }]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {entry.label}
            </Text>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  unit: { fontSize: 11, fontWeight: '600', minWidth: 28, marginTop: 1 },
  scale: { flex: 1 },
  swatches: { flexDirection: 'row', height: 10, borderRadius: 3, overflow: 'hidden' },
  swatch: { flex: 1 },
  labels: { flexDirection: 'row', marginTop: 3 },
  label: { flex: 1, fontSize: 10 },
});

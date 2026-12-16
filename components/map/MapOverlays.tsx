import React, { memo, useMemo } from 'react';
import { GeoJSONSource, Layer } from '@maplibre/maplibre-react-native';
import type { Feature, Point } from 'geojson';
import { cellOpacity } from '../../lib/map/layers';

interface GridOverlayProps {
  /** Serialized GridFeatureCollection (see lib/map/features.ts). */
  data: string;
  dark: boolean;
}

/**
 * The weather grid: translucent coloured cells, and value labels from zoom 9,
 * larger from zoom 11. Memoized so only a new `data` string reaches the
 * native source.
 */
export const GridOverlay = memo(function GridOverlay({ data, dark }: GridOverlayProps) {
  const opacity = cellOpacity(dark);
  return (
    <GeoJSONSource id="weather-grid" data={data}>
      <Layer
        id="weather-grid-cells"
        type="fill"
        filter={['==', ['geometry-type'], 'Polygon']}
        paint={{
          'fill-color': ['get', 'c'],
          // Cells still showing a coarser point's value are drawn fainter until their own data loads
          'fill-opacity': ['case', ['==', ['get', 'f'], 1], opacity * 0.6, opacity],
          // Antialiasing draws hairline seams between neighbouring cells
          'fill-antialias': false,
        }}
      />
      <Layer
        id="weather-grid-labels"
        type="symbol"
        minzoom={9}
        filter={['==', ['geometry-type'], 'Point']}
        layout={{
          'text-field': ['get', 'l'],
          'text-font': ['Noto Sans Bold'],
          'text-size': ['step', ['zoom'], 12, 11, 16],
          'text-allow-overlap': true,
          'text-ignore-placement': true,
        }}
        paint={{
          'text-color': dark ? '#FFFFFF' : '#1A1A1A',
          'text-halo-color': dark ? 'rgba(0,0,0,0.7)' : 'rgba(255,255,255,0.85)',
          'text-halo-width': 1.2,
        }}
      />
    </GeoJSONSource>
  );
});

interface LocationMarkerProps {
  lat: number;
  lon: number;
  color: string;
}

/** Dot on the forecast location the map is centred on. */
export const LocationMarker = memo(function LocationMarker({ lat, lon, color }: LocationMarkerProps) {
  const data = useMemo<Feature<Point>>(
    () => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: {} }),
    [lat, lon]
  );
  return (
    <GeoJSONSource id="forecast-location" data={data}>
      <Layer
        id="forecast-location-dot"
        type="circle"
        paint={{
          'circle-radius': 7,
          'circle-color': color,
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#FFFFFF',
        }}
      />
    </GeoJSONSource>
  );
});

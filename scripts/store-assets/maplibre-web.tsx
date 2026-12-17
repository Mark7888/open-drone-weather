/**
 * Web stand-in for @maplibre/maplibre-react-native, used only by the
 * store-asset generator (generate.js) so the Map tab can be captured from the
 * app's web build. It covers just the parts of the library the app uses (Map,
 * Camera, GeoJSONSource, Layer) and draws them with MapLibre GL JS, which the
 * generator loads into the page as window.maplibregl.
 *
 * metro.config.js swaps it in for the real library only when
 * EXPO_PUBLIC_WEB_MAP_SHIM=1; app builds never include it.
 */
import React, {
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { View } from 'react-native';

/* eslint-disable @typescript-eslint/no-explicit-any */
type GLMap = any;

interface MapState {
  map: GLMap | null;
  loaded: boolean;
}

const MapContext = createContext<MapState>({ map: null, loaded: false });
const SourceContext = createContext<string | null>(null);

function gl(): any {
  return (globalThis as any).maplibregl;
}

function viewState(map: GLMap) {
  const b = map.getBounds();
  const c = map.getCenter();
  return {
    center: [c.lng, c.lat],
    zoom: map.getZoom(),
    bearing: map.getBearing(),
    pitch: map.getPitch(),
    bounds: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()],
  };
}

export const Map = forwardRef<any, any>(function Map(props, ref) {
  const { style, mapStyle, attribution, children } = props;
  const container = useRef<HTMLDivElement | null>(null);
  const [state, setState] = useState<MapState>({ map: null, loaded: false });
  const callbacks = useRef(props);
  callbacks.current = props;

  useEffect(() => {
    const map = new (gl().Map)({
      container: container.current,
      style: mapStyle,
      attributionControl: attribution === false ? false : { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
      fadeDuration: 0,
    });
    // The native map keeps its attribution in the bottom-left corner
    if (attribution !== false) {
      map.removeControl(map._controls.find((c: any) => c instanceof gl().AttributionControl));
      map.addControl(new (gl().AttributionControl)({ compact: true }), 'bottom-left');
      // Collapsed to its (i) button, as the native map shows it
      map.once('load', () =>
        map.getContainer().querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show')
      );
    }
    map.on('load', () => {
      setState({ map, loaded: true });
      callbacks.current.onDidFinishLoadingMap?.();
    });
    map.on('error', (e: any) => {
      if (!map.isStyleLoaded()) callbacks.current.onDidFailLoadingMap?.(e);
    });
    map.on('moveend', () => callbacks.current.onRegionDidChange?.({ nativeEvent: viewState(map) }));
    // Lets the generator wait until tiles and overlays are drawn
    (globalThis as any).__odwMap = map;
    setState({ map, loaded: false });
    return () => map.remove();
    // The app remounts the map (new key) to change style; nothing else needs a new map
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapStyle]);

  useImperativeHandle(ref, () => ({
    getViewState: async () => viewState(state.map),
  }), [state.map]);

  return (
    <View style={style}>
      {React.createElement('div', { ref: container, style: { position: 'absolute', inset: 0 } })}
      <MapContext.Provider value={state}>{children}</MapContext.Provider>
    </View>
  );
});

export const Camera = forwardRef<any, any>(function Camera({ initialViewState, minZoom, maxZoom }, ref) {
  const { map } = useContext(MapContext);
  useEffect(() => {
    if (!map) return;
    if (minZoom != null) map.setMinZoom(minZoom);
    if (maxZoom != null) map.setMaxZoom(maxZoom);
    if (initialViewState) map.jumpTo(initialViewState);
    // Only the first view: later moves come through flyTo/easeTo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);
  useImperativeHandle(ref, () => ({
    flyTo: (options: any) => map?.flyTo(options),
    easeTo: (options: any) => map?.easeTo(options),
    jumpTo: (options: any) => map?.jumpTo(options),
  }), [map]);
  return null;
});

export function GeoJSONSource({ id, data, tolerance, children }: any) {
  const { map, loaded } = useContext(MapContext);
  const [added, setAdded] = useState(false);
  const json = typeof data === 'string' ? JSON.parse(data) : data;

  useEffect(() => {
    if (!map || !loaded) return;
    map.addSource(id, { type: 'geojson', data: json, tolerance: tolerance ?? 0.375 });
    setAdded(true);
    return () => {
      setAdded(false);
      if (map.getStyle()) {
        for (const layer of map.getStyle().layers) if (layer.source === id) map.removeLayer(layer.id);
        map.removeSource(id);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, loaded, id]);

  useEffect(() => {
    if (added) map.getSource(id)?.setData(json);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [added, data]);

  return added ? <SourceContext.Provider value={id}>{children}</SourceContext.Provider> : null;
}

export function Layer({ id, type, filter, paint, layout, minzoom, maxzoom }: any) {
  const { map } = useContext(MapContext);
  const source = useContext(SourceContext);
  useEffect(() => {
    if (!map || !source) return;
    const spec: any = { id, type, source, paint: paint ?? {}, layout: layout ?? {} };
    if (filter) spec.filter = filter;
    if (minzoom != null) spec.minzoom = minzoom;
    if (maxzoom != null) spec.maxzoom = maxzoom;
    map.addLayer(spec);
    return () => {
      if (map.getStyle() && map.getLayer(id)) map.removeLayer(id);
    };
    // Paint and layout are fixed for a mounted layer in this app, except the theme, which remounts the map
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, source, id]);
  return null;
}

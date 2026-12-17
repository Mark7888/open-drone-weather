// Learn more: https://docs.expo.dev/guides/customizing-metro
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// The Play Store screenshot script (scripts/store-assets) builds the web
// version with EXPO_PUBLIC_WEB_MAP_SHIM=1, which draws the Map tab with
// MapLibre GL JS in place of the native library. Normal builds are unchanged.
if (process.env.EXPO_PUBLIC_WEB_MAP_SHIM === '1') {
  const shim = path.resolve(__dirname, 'scripts/store-assets/maplibre-web.tsx');
  const resolveRequest = config.resolver.resolveRequest;
  config.resolver.resolveRequest = (context, moduleName, platform) => {
    if (platform === 'web' && moduleName === '@maplibre/maplibre-react-native') {
      return { type: 'sourceFile', filePath: shim };
    }
    return (resolveRequest ?? context.resolveRequest)(context, moduleName, platform);
  };
}

module.exports = config;

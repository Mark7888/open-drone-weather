import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useColorScheme, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSettingsHydrated, useSettingsStore } from '../store/settingsStore';
import { getColors } from '../theme/colors';
import { LanguagePicker } from '../components/LanguagePicker';
import { DEFAULT_LANGUAGE, useTranslation } from '../lib/i18n';

export default function RootLayout() {
  const systemScheme = useColorScheme();
  const themeOverride = useSettingsStore((s) => s.themeOverride);
  const language = useSettingsStore((s) => s.language);
  const setLanguage = useSettingsStore((s) => s.setLanguage);
  const hydrated = useSettingsHydrated();
  // Subscribes the navigator to the language, so screen titles follow it
  useTranslation();
  const colors = getColors(themeOverride, systemScheme);
  const isDark = colors.background === '#121212';

  // Wait for saved settings, so the first-start language step isn't shown by mistake
  if (!hydrated) {
    return <View style={{ flex: 1, backgroundColor: colors.background }} />;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {language === null ? (
        // First start: choose a language before the app (and its location prompt) starts
        <LanguagePicker initialLanguage={DEFAULT_LANGUAGE} onDone={setLanguage} />
      ) : (
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.surface },
            headerTintColor: colors.textPrimary,
            contentStyle: { backgroundColor: colors.background },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen
            name="day/[date]"
            options={{
              presentation: 'modal',
              headerShown: false,
            }}
          />
          <Stack.Screen
            name="location-search"
            options={{
              presentation: 'modal',
              headerShown: false,
            }}
          />
          <Stack.Screen
            name="language"
            options={{
              presentation: 'modal',
              headerShown: false,
            }}
          />
        </Stack>
      )}
    </GestureHandlerRootView>
  );
}

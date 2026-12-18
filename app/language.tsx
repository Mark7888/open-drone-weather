import { useRouter } from 'expo-router';
import { LanguagePicker } from '../components/LanguagePicker';
import { useSettingsStore } from '../store/settingsStore';
import { DEFAULT_LANGUAGE } from '../lib/i18n';

/** Language picker opened from Settings. */
export default function LanguageScreen() {
  const router = useRouter();
  const language = useSettingsStore((s) => s.language);
  const setLanguage = useSettingsStore((s) => s.setLanguage);

  return (
    <LanguagePicker
      initialLanguage={language ?? DEFAULT_LANGUAGE}
      onBack={() => router.back()}
      onDone={(code) => {
        setLanguage(code);
        router.back();
      }}
    />
  );
}

import React, { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../theme/useTheme';
import { LANGUAGES, LanguageInfo, resolveLanguage, translate } from '../lib/i18n';

interface LanguagePickerProps {
  /** Language selected when the picker opens. */
  initialLanguage: string;
  /** Called with the selected language when the user taps Done. */
  onDone: (language: string) => void;
  /** Shows a back button that calls this (when opened from Settings). */
  onBack?: () => void;
}

/** Lower-case, without accents, so "espanol" finds "Español". */
function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function matches(language: LanguageInfo, query: string): boolean {
  if (!query) return true;
  return normalize(language.name).includes(query) || normalize(language.code).startsWith(query);
}

/**
 * Full-screen language list, like a phone's first-start language step:
 * search at the top, the languages (English first, then by name), and a
 * Done button bottom right. The Done row rides on top of the keyboard and
 * the list shrinks to the space left, so every row can still be scrolled to.
 */
export function LanguagePicker({ initialLanguage, onDone, onBack }: LanguagePickerProps) {
  const colors = useTheme();
  const insets = useSafeAreaInsets();
  const [selected, setSelected] = useState(() => resolveLanguage(initialLanguage));
  const [query, setQuery] = useState('');
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hide = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const normalizedQuery = normalize(query);
  const visible = useMemo(
    () => LANGUAGES.filter((l) => matches(l, normalizedQuery)),
    [normalizedQuery]
  );

  // The picker speaks the selected language, so a user can tell they picked the right one
  const tr = (key: string) => translate(key, undefined, selected);

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.background }]}
      behavior="padding"
    >
      <View
        style={[
          styles.header,
          { backgroundColor: colors.surface, borderBottomColor: colors.border, paddingTop: insets.top + 16 },
        ]}
      >
        {onBack ? (
          <TouchableOpacity onPress={onBack} style={[styles.backBtn, { top: insets.top + 12 }]} hitSlop={8}>
            <MaterialCommunityIcons name="arrow-left" size={24} color={colors.textPrimary} />
          </TouchableOpacity>
        ) : null}
        <MaterialCommunityIcons name="translate" size={36} color={colors.tabBarActive} />
        <Text style={[styles.title, { color: colors.textPrimary }]}>{tr('languagePicker.title')}</Text>
        <View style={[styles.searchBar, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}>
          <MaterialCommunityIcons name="magnify" size={18} color={colors.textSecondary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={tr('languagePicker.searchPlaceholder')}
            placeholderTextColor={colors.textSecondary}
            style={[styles.searchInput, { color: colors.textPrimary }]}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            onSubmitEditing={() => Keyboard.dismiss()}
          />
          {query ? (
            <TouchableOpacity onPress={() => setQuery('')} hitSlop={8}>
              <MaterialCommunityIcons name="close-circle" size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      <FlatList
        style={styles.list}
        data={visible}
        keyExtractor={(item) => item.code}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <Text style={[styles.empty, { color: colors.textSecondary }]}>{tr('languagePicker.noResults')}</Text>
        }
        renderItem={({ item }) => {
          const isSelected = item.code === selected;
          return (
            <TouchableOpacity
              style={[styles.row, { borderBottomColor: colors.border }]}
              onPress={() => setSelected(item.code)}
              accessibilityRole="radio"
              accessibilityState={{ selected: isSelected }}
            >
              <Text
                style={[
                  styles.rowText,
                  { color: isSelected ? colors.tabBarActive : colors.textPrimary },
                  isSelected && styles.rowTextSelected,
                ]}
              >
                {item.name}
              </Text>
              <MaterialCommunityIcons
                name={isSelected ? 'radiobox-marked' : 'radiobox-blank'}
                size={22}
                color={isSelected ? colors.tabBarActive : colors.textSecondary}
              />
            </TouchableOpacity>
          );
        }}
      />

      <View
        style={[
          styles.footer,
          {
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
            // The keyboard covers the navigation bar, so only pad for it when the keyboard is down
            paddingBottom: (keyboardVisible ? 0 : insets.bottom) + 12,
          },
        ]}
      >
        <TouchableOpacity
          style={[styles.doneButton, { backgroundColor: colors.tabBarActive }]}
          onPress={() => {
            Keyboard.dismiss();
            onDone(selected);
          }}
          accessibilityRole="button"
          accessibilityLabel={tr('languagePicker.done')}
        >
          <MaterialCommunityIcons name="arrow-right" size={26} color="#FFFFFF" />
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
    gap: 12,
  },
  backBtn: { position: 'absolute', left: 12, padding: 4, zIndex: 1 },
  title: { fontSize: 22, fontWeight: '600', textAlign: 'center' },
  searchBar: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    gap: 6,
  },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 9 },
  list: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 15,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowText: { fontSize: 16, flex: 1 },
  rowTextSelected: { fontWeight: '600' },
  empty: { textAlign: 'center', padding: 32, fontSize: 14 },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  doneButton: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
});

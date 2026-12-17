/// <reference types="expo/types/metro-require" />
import { useCallback } from 'react';
import { useSettingsStore } from '../../store/settingsStore';

/**
 * Translations live in /locales, one JSON file per language, named by its
 * language code (en.json, de.json, pt-BR.json...). Every file found there is
 * bundled, so adding a language means adding a file: no code changes.
 *
 * Each file has:
 *   "language":   the language's name in itself, e.g. "Deutsch" (required)
 *   "dateLocale": BCP 47 locale for dates, e.g. "de-DE" (optional, defaults to the file name)
 *   everything else: nested sections of strings, looked up as "section.key".
 *
 * A key missing from a language falls back to English, then to the key itself.
 * Values can hold {{placeholders}}, filled from the params passed to t().
 */

type Dict = { [key: string]: string | Dict };

interface LocaleFile {
  language: string;
  dateLocale?: string;
  [section: string]: unknown;
}

export interface LanguageInfo {
  code: string;
  /** The language's own name for itself, e.g. "Deutsch". */
  name: string;
}

export type TranslateParams = Record<string, string | number>;
export type TFunction = (key: string, params?: TranslateParams) => string;

export const DEFAULT_LANGUAGE = 'en';

function isLocaleFile(value: unknown): value is LocaleFile {
  return !!value && typeof (value as LocaleFile).language === 'string';
}

function loadLocales(): Record<string, LocaleFile> {
  const result: Record<string, LocaleFile> = {};
  const context = require.context('../../locales', false, /\.json$/);
  for (const path of context.keys()) {
    const code = path.replace(/^.*\//, '').replace(/\.json$/, '');
    const mod = context(path);
    const data = isLocaleFile(mod) ? mod : mod?.default;
    if (isLocaleFile(data)) {
      result[code] = data;
    } else if (__DEV__) {
      console.warn(`locales/${code}.json has no "language" name and was skipped`);
    }
  }
  return result;
}

const LOCALES = loadLocales();

/** All bundled languages: the default (English) first, then by name. */
export const LANGUAGES: LanguageInfo[] = Object.entries(LOCALES)
  .map(([code, file]) => ({ code, name: file.language }))
  .sort((a, b) => {
    if (a.code === DEFAULT_LANGUAGE) return -1;
    if (b.code === DEFAULT_LANGUAGE) return 1;
    return a.name.localeCompare(b.name);
  });

/** The code if that language is bundled, else English. */
export function resolveLanguage(code: string | null | undefined): string {
  return code && LOCALES[code] ? code : DEFAULT_LANGUAGE;
}

export function languageName(code: string | null | undefined): string {
  return LOCALES[resolveLanguage(code)]?.language ?? code ?? '';
}

function lookup(code: string, key: string): string | undefined {
  let node: unknown = LOCALES[code];
  for (const part of key.split('.')) {
    if (!node || typeof node !== 'object') return undefined;
    node = (node as Dict)[part];
  }
  return typeof node === 'string' ? node : undefined;
}

function interpolate(text: string, params?: TranslateParams): string {
  if (!params) return text;
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name: string) =>
    params[name] !== undefined ? String(params[name]) : match
  );
}

/** Translates `key` into `language` (default: the user's chosen language). */
export function translate(key: string, params?: TranslateParams, language?: string): string {
  const code = resolveLanguage(language ?? useSettingsStore.getState().language);
  const text = lookup(code, key) ?? lookup(DEFAULT_LANGUAGE, key);
  if (text === undefined) {
    if (__DEV__) console.warn(`Missing translation: ${key}`);
    return key;
  }
  return interpolate(text, params);
}

/** Shorthand for translate() in the user's chosen language, for code outside components. */
export const t: TFunction = (key, params) => translate(key, params);

/** Locale for formatting dates in the user's chosen language. */
export function getDateLocale(language?: string): string {
  const code = resolveLanguage(language ?? useSettingsStore.getState().language);
  return LOCALES[code]?.dateLocale ?? code;
}

/**
 * Translation hook. Components that call it re-render when the language
 * changes, which also refreshes anything they format with translate() or
 * getDateLocale() during render.
 */
export function useTranslation(): { t: TFunction; language: string } {
  const language = resolveLanguage(useSettingsStore((s) => s.language));
  const tr = useCallback<TFunction>(
    (key, params) => translate(key, params, language),
    [language]
  );
  return { t: tr, language };
}

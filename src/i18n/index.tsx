import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { en } from './en';
import { ja } from './ja';
import type { Dictionary, Locale, MessageKey } from './types';

export type { Locale, MessageKey } from './types';

interface LanguageDef {
  code: Locale;
  /** Short label for the switcher toggle. */
  label: string;
  /** BCP 47 tag for Intl formatting and <html lang>. */
  intlLocale: string;
  dictionary: Dictionary;
}

/**
 * Language registry. To add a language: create a dictionary file
 * typed as Dictionary, add its code to Locale in types.ts, and add
 * one entry here.
 */
export const LANGUAGES: LanguageDef[] = [
  { code: 'ja', label: 'JA', intlLocale: 'ja-JP', dictionary: ja },
  { code: 'en', label: 'EN', intlLocale: 'en-US', dictionary: en },
];

const STORAGE_KEY = 'curta-lab-lang';
const DEFAULT_LOCALE: Locale = 'ja';

function isLocale(value: string | null): value is Locale {
  return LANGUAGES.some((l) => l.code === value);
}

/** Initial language: ?lang= > saved choice > browser language > ja. */
function detectLocale(): Locale {
  const fromUrl = new URLSearchParams(window.location.search).get('lang');
  if (isLocale(fromUrl)) return fromUrl;

  let saved: string | null = null;
  try {
    saved = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    // localStorage may be unavailable (private mode etc.); continue detection.
  }
  if (isLocale(saved)) return saved;

  const browser = window.navigator.language ?? '';
  if (browser.toLowerCase().startsWith('ja')) return 'ja';
  if (browser) return 'en';
  return DEFAULT_LOCALE;
}

export interface LanguageContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  languages: LanguageDef[];
  /** Translate a dot-path key, interpolating {name} placeholders. */
  t: (key: MessageKey, params?: Record<string, string | number>) => string;
  /** Locale-aware grouped number, e.g. 1,234,567. */
  formatNumber: (value: number) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

function setMeta(selector: string, content: string) {
  document.querySelector(selector)?.setAttribute('content', content);
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(detectLocale);
  const def = LANGUAGES.find((l) => l.code === locale) ?? LANGUAGES[0];

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage failures; the URL still carries the choice.
    }
    const url = new URL(window.location.href);
    url.searchParams.set('lang', next);
    window.history.replaceState(null, '', url);
  }, []);

  // Keep <html lang>, title and meta in sync. The static HTML stays
  // Japanese, so crawlers that do not run JS still see Japanese OGP.
  useEffect(() => {
    document.documentElement.lang = def.code;
    document.title = def.dictionary.meta.title;
    setMeta('meta[name="description"]', def.dictionary.meta.description);
    setMeta('meta[property="og:title"]', def.dictionary.meta.title);
    setMeta('meta[property="og:description"]', def.dictionary.meta.ogDescription);
  }, [def]);

  const value = useMemo<LanguageContextValue>(() => {
    const numberFormat = new Intl.NumberFormat(def.intlLocale);
    return {
      locale,
      setLocale,
      languages: LANGUAGES,
      t: (key, params) => {
        const [section, name] = key.split('.') as [keyof Dictionary, string];
        const table = def.dictionary[section] as Record<string, string>;
        let text = table[name] ?? key;
        if (params) {
          for (const [param, replacement] of Object.entries(params)) {
            text = text.replaceAll(`{${param}}`, String(replacement));
          }
        }
        return text;
      },
      formatNumber: (n) => numberFormat.format(n),
    };
  }, [def, locale, setLocale]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
  return ctx;
}

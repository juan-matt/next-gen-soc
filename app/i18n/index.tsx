'use client';

import { ID } from '@/i18n/id';
import { createContext, ReactElement, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

// UI language. English text is the key; app/i18n/id.ts maps it to Indonesian.
// A missing translation falls back to the English text.
export type Lang = 'en' | 'id';
export const LANGS: { value: Lang; label: string; name: string }[] = [
  { value: 'en', label: 'EN', name: 'English' },
  { value: 'id', label: 'ID', name: 'Bahasa Indonesia' }
];
const STORAGE_KEY = 'demc-lang';
export const LANG_EVENT = 'demc-lang-change';

type Vars = Record<string, string | number | null | undefined>;

export const translate = (lang: Lang, text: string, vars?: Vars): string => {
  let out = lang === 'id' ? ID[text] ?? text : text;
  if (vars) {
    for (const [key, value] of Object.entries(vars)) out = out.split(`{${key}}`).join(String(value ?? ''));
  }
  return out;
};

interface II18n {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (text: string, vars?: Vars) => string;
  locale: string; // for dates and numbers
}

const I18nContext = createContext<II18n>({
  lang: 'en',
  setLang: () => undefined,
  t: (text, vars) => translate('en', text, vars),
  locale: 'en-GB'
});

export const storedLang = (): Lang => {
  if (typeof window === 'undefined') return 'en';
  return window.localStorage.getItem(STORAGE_KEY) === 'id' ? 'id' : 'en';
};

export function LanguageProvider(props: { children: ReactNode }): ReactElement {
  const [lang, setLangState] = useState<Lang>('en');
  useEffect((): void => {
    setLangState(storedLang());
  }, []);
  useEffect((): void => {
    document.documentElement.lang = lang;
  }, [lang]);
  const setLang = useCallback((next: Lang): void => {
    window.localStorage.setItem(STORAGE_KEY, next);
    document.cookie = `DEMC_LANG=${next}; path=/; max-age=31536000; samesite=lax`;
    setLangState(next);
    window.dispatchEvent(new CustomEvent(LANG_EVENT, { detail: next }));
  }, []);
  const value = useMemo<II18n>(
    () => ({
      lang,
      setLang,
      t: (text, vars) => translate(lang, text, vars),
      locale: lang === 'id' ? 'id-ID' : 'en-GB'
    }),
    [lang, setLang]
  );
  return <I18nContext.Provider value={value}>{props.children}</I18nContext.Provider>;
}

export const useI18n = (): II18n => useContext(I18nContext);

// <T>Some text</T>: translated text where a hook is not handy.
export function T(props: { children: string }): ReactElement {
  const { t } = useI18n();
  return <>{t(props.children)}</>;
}

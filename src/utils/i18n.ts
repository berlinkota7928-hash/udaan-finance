import { useState, useEffect } from 'react';

export type AppLanguage = 'en' | 'hi';

const LANG_KEY = 'udaan_lang_v1';

export function getAppLanguage(): AppLanguage {
  try {
    const val = localStorage.getItem(LANG_KEY);
    return val === 'hi' ? 'hi' : 'en';
  } catch {
    return 'en';
  }
}

export function setAppLanguage(lang: AppLanguage): void {
  try {
    localStorage.setItem(LANG_KEY, lang);
    window.dispatchEvent(new CustomEvent('udaan_lang_change', { detail: { lang } }));
  } catch {
    // ignore storage limits
  }
}

export function useLanguage(): {
  lang: AppLanguage;
  setLang: (lang: AppLanguage) => void;
  t: (enText: string, hiText: string) => string;
} {
  const [lang, setLangState] = useState<AppLanguage>(() => getAppLanguage());

  useEffect(() => {
    const onChange = () => setLangState(getAppLanguage());
    window.addEventListener('udaan_lang_change', onChange);
    return () => window.removeEventListener('udaan_lang_change', onChange);
  }, []);

  const setLang = (next: AppLanguage) => {
    setAppLanguage(next);
    setLangState(next);
  };

  const t = (enText: string, hiText: string) => (lang === 'hi' ? hiText : enText);

  return { lang, setLang, t };
}

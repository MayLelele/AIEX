import { create } from 'zustand';

export type Locale = 'zh' | 'en';
const LOCALE_KEY = 'ai-futures-locale-v1';
const PREVIOUS_LANGUAGE_KEY = 'ai-futures-news-language-v1';

function getInitialLocale(): Locale {
  try {
    return (localStorage.getItem(LOCALE_KEY) ?? localStorage.getItem(PREVIOUS_LANGUAGE_KEY)) === 'en' ? 'en' : 'zh';
  } catch {
    return 'zh';
  }
}

export const useLocaleStore = create<{
  locale: Locale;
  setLocale: (locale: Locale) => void;
}>()((set) => ({
  locale: getInitialLocale(),
  setLocale: (locale) => {
    set({ locale });
    try {
      localStorage.setItem(LOCALE_KEY, locale);
    } catch {
      // 当前页面内仍可切换语言。
    }
  },
}));

import english from './en.json';
import chinese from './zh.json';
import type { Locale } from './localeStore';

const catalogs: Record<Locale, Readonly<Record<string, string>>> = { zh: chinese, en: english };
const han = /\p{Script=Han}/u;
const placeholder = /\{\d+\}/g;
const escapePattern = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function getPatterns(catalog: Readonly<Record<string, string>>) {
  return Object.entries(catalog)
    .filter(([source]) => source.includes('{0}'))
    .sort(([a], [b]) => b.replace(placeholder, '').length - a.replace(placeholder, '').length)
    .map(([source, target]) => ({
      pattern: new RegExp('^' + source.split(placeholder).map(escapePattern).join('(.*?)') + '$', 's'),
      target,
    }));
}

const patterns = { en: getPatterns(english), zh: getPatterns(chinese) };

export function hasTranslation(text: string): boolean {
  const trimmed = text.trim();
  return han.test(trimmed) || Object.hasOwn(chinese, trimmed)
    || patterns.zh.some(({ pattern }) => pattern.test(trimmed));
}

export function translate(text: string, locale: Locale): string {
  if (locale === 'en' && !han.test(text)) return text;
  const trimmed = text.trim();
  const catalog = catalogs[locale];
  let localized = Object.hasOwn(catalog, trimmed) ? catalog[trimmed] : undefined;
  if (localized === undefined) {
    for (const { pattern, target } of patterns[locale]) {
      const match = pattern.exec(trimmed);
      if (match) {
        localized = target.replace(/\{(\d+)\}/g, (_, index: string) => translate(match[Number(index) + 1] ?? '', locale));
        break;
      }
    }
  }
  return localized === undefined ? text : text.replace(trimmed, () => localized);
}

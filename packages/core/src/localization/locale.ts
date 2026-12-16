/** Provides language, messages, and cached for locale. */

const messages = {
  en: { Value: 'Value' },
  de: { Value: 'Wert' },
  es: { Value: 'Valor' },
  fr: { Value: 'Valeur' },
  zh: { Value: '数值' },
} as const;
export type Language = keyof typeof messages;
export type LocaleMessages = Readonly<Record<string, string>>;
export interface LocaleOptions {
  locale?: string;
  messages?: LocaleMessages;
}
export interface ResolvedLocale {
  locale: string;
  language: Language;
}
const own = (value: object, key: PropertyKey): boolean => Object.prototype.hasOwnProperty.call(value, key);

// Formatting resolves the locale for every axis label; canonicalization is
// comparatively expensive, while hosts use only a handful of locale tags.
const resolvedLocales = new Map<string, Readonly<ResolvedLocale>>();

/** Preserve supported canonical regional tags; never infer locale from the host. */
export function resolveLocale(requested?: string): Readonly<ResolvedLocale> {
  const key = requested ?? 'en';
  const cached = resolvedLocales.get(key);
  if (cached) return cached;
  let resolved: Readonly<ResolvedLocale> = Object.freeze({ locale: 'en', language: 'en' as Language });
  try {
    const locale = Intl.getCanonicalLocales(key.replace(/_/g, '-'))[0];
    const language = locale?.split('-')[0];
    if (locale && language && own(messages, language))
      resolved = Object.freeze({ locale, language: language as Language });
  } catch {
    /* Invalid tags use the same English fallback as unsupported languages. */
  }
  if (resolvedLocales.size >= 32) resolvedLocales.clear();
  resolvedLocales.set(key, resolved);
  return resolved;
}

export function createTranslator(
  requested = 'en',
  overrides?: LocaleMessages,
  catalogs: Readonly<Record<Language, LocaleMessages>> = messages,
) {
  const catalog = catalogs[resolveLocale(requested).language];
  return (source: string, params?: Readonly<Record<string, string | number>>): string => {
    const template =
      overrides && own(overrides, source) && typeof overrides[source] === 'string'
        ? overrides[source]
        : own(catalog, source)
          ? catalog[source]
          : own(catalogs.en, source)
            ? catalogs.en[source]
            : source;
    return (template ?? source).replace(/\{([^{}]+)\}/g, (placeholder, key: string) =>
      params && own(params, key) ? String(params[key]) : placeholder,
    );
  };
}

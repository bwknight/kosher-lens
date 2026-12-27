import type { Lookup } from "./api";
import type { Lang } from "./i18n";

export const MARKETS = ["IL", "US", "CA", "GB", "FR", "IT", "DE", "AT", "BE", "CH", "ES", "NL", "HU", "PL", "SE"];
export interface Entry { lookup: Lookup; date: number }
export interface Settings { country: string; lang: Lang; aiConsent: boolean }

// Private browsing can refuse storage. The app then works without remembering anything.
export function load<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(`kl.${key}`) ?? "null") ?? fallback; } catch { return fallback; }
}
export function save(key: string, value: unknown) {
  try { localStorage.setItem(`kl.${key}`, JSON.stringify(value)); } catch { /* see above */ }
}

export function initialSettings(): Settings {
  const region = new Intl.Locale(navigator.language).region ?? "";
  return {
    country: MARKETS.includes(region) ? region : "US",
    lang: /^(he|iw)\b/.test(navigator.language) ? "he" : "en",
    aiConsent: false, ...load<Partial<Settings>>("settings", {}),
  };
}

export const remember = (history: Entry[], lookup: Lookup): Entry[] =>
  [{ lookup, date: Date.now() }, ...history.filter((e) => e.lookup.product.id !== lookup.product.id)].slice(0, 200);

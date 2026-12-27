/** Text normalisation and strict product matching. Deliberately prefers missing a match to inventing one. */

const UNITS: Record<string, [string, number]> = {
  g: ["g", 1], gr: ["g", 1], gm: ["g", 1], gram: ["g", 1], grams: ["g", 1], grammes: ["g", 1], ג: ["g", 1], גר: ["g", 1], גרם: ["g", 1],
  kg: ["g", 1000], kilo: ["g", 1000], קג: ["g", 1000], קילו: ["g", 1000],
  oz: ["g", 28.3495], lb: ["g", 453.592], lbs: ["g", 453.592],
  ml: ["ml", 1], מל: ["ml", 1], cl: ["ml", 10], l: ["ml", 1000], lt: ["ml", 1000], ltr: ["ml", 1000], liter: ["ml", 1000], litre: ["ml", 1000], ל: ["ml", 1000], ליטר: ["ml", 1000],
};
const UNIT = Object.keys(UNITS).sort((a, b) => b.length - a.length).join("|");
const SIZE = new RegExp(`(?<![\\p{L}\\p{N}.])(?:(\\d+)\\s*[x×*]\\s*)?(\\d+(?:[.,]\\d+)?)\\s*(${UNIT})(?![\\p{L}\\p{N}])`, "gu");
const STOP = new Set(["the", "of", "and", "with", "in", "de", "di", "la", "le", "et", "con", "של", "עם", "את"]);

export function clean(text: string): string {
  return text.normalize("NFKD")
    .replace(/[\p{M}]/gu, "")                 // accents and Hebrew vowel points
    .replace(/(?<=\p{L})["'’`׳״”“]+(?=\p{L})/gu, "") // מ"ל becomes מל, Kellogg's becomes Kelloggs
    .toLowerCase();
}

const POUNDS_OUNCES = /(\d+)\s*lbs?\.?\s*(\d+(?:\.\d+)?)\s*oz/gu;

/** A normalised size such as "190g" or "4x100g"; null when absent. */
export function sizeKey(...texts: (string | null | undefined)[]): string | null {
  for (const text of texts) {
    if (!text) continue;
    // "1 lb 2 oz" is one size, not two.
    const joined = clean(text).replace(POUNDS_OUNCES, (_, lb, oz) => `${Number(lb) * 16 + Number(oz)} oz`);
    for (const m of joined.matchAll(SIZE)) {
      const [unit, factor] = UNITS[m[3]!]!;
      const value = Number(m[2]!.replace(",", ".")) * factor;
      if (value > 0) return `${m[1] && m[1] !== "1" ? `${Number(m[1])}x` : ""}${Math.round(value)}${unit}`;
    }
  }
  return null;
}

export function tokens(...texts: (string | null | undefined)[]): string[] {
  const out = new Set<string>();
  for (const text of texts) {
    if (!text) continue;
    for (const w of clean(text).replace(SIZE, " ").split(/[^\p{L}\p{N}%]+/u)) {
      // Long digit runs are catalogue numbers, not part of the product's name.
      if (!w || STOP.has(w) || /^\d{5,}$/.test(w) || (w.length < 2 && !/\d/.test(w))) continue;
      out.add(w);
    }
  }
  return [...out].sort();
}

export const identityKey = (brand?: string | null, name?: string | null): string | null => {
  const b = tokens(brand), n = tokens(name);
  // A brand alone, or a name without a brand, does not identify a product.
  if (!b.length || !n.some((t) => !b.includes(t))) return null;
  return tokens(brand, name).join(" ");
};

export interface Named { name: string | null; nameAlt: string | null; brand: string | null; size: string | null }
export type MatchLevel = "strict" | "near" | "none";

/**
 * strict: the product's brand appears in the listing, all other name words are equal, and the
 * listing's size (if it gives one) equals the product's. A listing without a size covers every size.
 */
export function matchNames(product: Named, listing: Named): MatchLevel {
  const brand = new Set(tokens(product.brand));
  const listingBrand = new Set(tokens(listing.brand));
  const sizeP = sizeKey(product.size, product.name, product.nameAlt);
  const sizeL = sizeKey(listing.size, listing.name, listing.nameAlt);
  let best: MatchLevel = "none";
  for (const pn of [product.name, product.nameAlt]) {
    for (const ln of [listing.name, listing.nameAlt]) {
      if (!pn || !ln) continue;
      const pAll = tokens(pn), lAll = tokens(ln);
      const isBrand = (t: string) => brand.has(t);
      const p = pAll.filter((t) => !isBrand(t)), l = lAll.filter((t) => !isBrand(t));
      const lWords = new Set([...lAll, ...listingBrand]);
      const brandOk = brand.size > 0 && [...brand].every((t) => lWords.has(t));
      if (p.length && brandOk && (!sizeL || sizeP === sizeL) && p.length === l.length && p.every((t) => l.includes(t))) return "strict";
      const shared = p.filter((t) => l.includes(t)).length;
      const union = new Set([...p, ...l]).size;
      if (shared && shared / union >= 0.5) best = "near";
    }
  }
  return best;
}

import type { Identity } from "./catalog.js";

export interface OffProduct extends Identity { ingredients: string | null }
export type BarcodeLookup = (gtin14: string) => Promise<OffProduct | null>;

const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 2000) : null);

/** Name and ingredients only. Open Food Facts is user-edited, so its kosher labels are ignored. */
export const lookupOpenFoodFacts: BarcodeLookup = async (gtin14) => {
  const code = gtin14.replace(/^0+/, "").padStart(gtin14.startsWith("000000") ? 8 : 13, "0");
  const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}?fields=product_name,product_name_en,brands,quantity,ingredients_text`, {
    headers: { "User-Agent": "KosherLens/1.0" }, signal: AbortSignal.timeout(5000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Open Food Facts returned ${res.status}`);
  const p = ((await res.json()) as { product?: Record<string, unknown> }).product;
  if (!p) return null;
  const name = text(p.product_name) ?? text(p.product_name_en);
  if (!name) return null;
  return { name, nameAlt: text(p.product_name_en), brand: text(p.brands)?.split(",")[0]!.trim() || null, size: text(p.quantity), ingredients: text(p.ingredients_text) };
};

import { t } from "./i18n";
import { load, save } from "./store";

export type Verdict = "kosher" | "not_kosher" | "unverified";
export interface Product { id: string; name: string | null; nameAlt: string | null; brand: string | null; size: string | null }
export interface Ruling {
  verdict: Verdict; reason: string; source: string | null; certifier: string | null; category: string | null;
  conditions: string | null; date: string | null; concerns: { ingredient: string }[]; nearMatches: string[];
}
export interface Lookup { product: Product; result: Ruling; needsSymbolPhoto?: boolean; checking?: boolean }
export interface Rect { x: number; y: number; width: number; height: number }
export interface LiveItem extends Lookup { box: Rect }

export class ApiError extends Error { constructor(readonly code: string) { super(code); } }

export function explain(err: unknown): string {
  switch (err instanceof ApiError ? err.code : "") {
    case "offline": return t("Can't reach KosherLens. Check your connection and try again.");
    case "invalid_barcode": return t("That barcode wasn't read correctly. Try again.");
    case "store_barcode": return t("This barcode was printed by the store, so it can't identify the product. Take a photo instead.");
    case "ai_budget_reached": return t("Photo reading has reached its daily limit. Barcode scanning still works.");
    case "ai_unavailable": return t("Photo reading isn't available right now. Barcode scanning still works.");
    case "bad_image": return t("That photo couldn't be read. Try another one.");
    case "too_many_requests": return t("Too many scans at once. Wait a minute and try again.");
    default: return t("Something went wrong. Try again.");
  }
}

let token = load<string | null>("token", null);
let registering: Promise<string> | null = null;

async function call(path: string, init: RequestInit): Promise<Response> {
  try { return await fetch(`/v1${path}`, { ...init, signal: AbortSignal.timeout(75_000) }); } catch { throw new ApiError("offline"); }
}
async function reply<T>(r: Response): Promise<T> {
  const body = await r.json().catch(() => null);
  if (!r.ok || !body) throw new ApiError(body?.error ?? "bad_reply");
  return body as T;
}
/** An anonymous token, created on first use. Parallel requests share one registration. */
const register = () => (registering ??= call("/devices", { method: "POST" }).then((r) => reply<{ token: string }>(r))
  .then((r) => { token = r.token; save("token", token); return token; }).finally(() => { registering = null; }));

async function send<T>(path: string, init: RequestInit = {}): Promise<T> {
  const attempt = async () => {
    const used = token ?? (await register());
    const r = await call(path, { ...init, headers: { ...init.headers, authorization: `Bearer ${used}` } });
    if (r.status === 401 && token === used) token = null;
    return r;
  };
  let r = await attempt();
  if (r.status === 401) r = await attempt();
  return reply<T>(r);
}

const form = (fields: Record<string, string>, photos: Blob[]) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  photos.forEach((p, i) => f.append("photo", p, `${i}.jpg`));
  return f;
};

export const api = {
  barcode(code: string, country: string, format?: string, scan?: string) {
    const q = new URLSearchParams({ country });
    if (format === "upc_e") q.set("symbology", "upce");
    if (scan) { q.set("scan", scan); q.set("mode", "live"); }
    return send<Lookup>(`/barcode/${encodeURIComponent(code)}?${q}`);
  },
  product: (id: string, country: string) => send<Lookup>(`/products/${id}?country=${country}`),
  photo: (photos: Blob[], country: string, barcode?: string) => send<Lookup>("/photo", { method: "POST", body: form({ country, ...(barcode ? { barcode } : {}) }, photos) }),
  frame: (jpeg: Blob, country: string, scan: string) => send<{ items: LiveItem[] }>(`/live/frame?country=${country}&scan=${scan}`, { method: "POST", body: form({}, [jpeg]) }).then((r) => r.items),
  report: (productId: string, message: string) => send("/reports", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ productId, message }) }),
};

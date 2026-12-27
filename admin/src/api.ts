import { useCallback, useEffect, useState } from "react";

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, detail?: string) { super(detail || MESSAGES[code] || `The request failed (${status}).`); }
}
const MESSAGES: Record<string, string> = {
  wrong_login: "Wrong email or password.",
  too_many_requests: "Too many attempts. Wait a minute and try again.",
  has_decisions: "This product has a decision history. Merge the other product into this one instead.",
  bad_merge_target: "Pick a different product to merge into.",
  slug_taken: "That short name is already used.",
  not_pending: "This import was already handled. Reload the page.",
};

export async function api<T = unknown>(path: string, body?: unknown, method = body === undefined ? "GET" : "POST"): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/admin/api${path}`, { method, ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) });
  } catch { throw new ApiError(0, "offline", "The server can't be reached. Check your connection and try again."); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && data.error === "signed_out") window.dispatchEvent(new Event("signed-out"));
    throw new ApiError(res.status, data.error ?? "", data.detail);
  }
  return data as T;
}

/** Loads data for a page. Keeps the old data on screen while reloading. */
export function useLoad<T>(path: string) {
  const [state, set] = useState<{ data?: T; error?: string; path?: string }>({});
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let live = true;
    api<T>(path).then((data) => live && set({ data, path }), (e: Error) => live && set((s) => ({ ...s, error: e.message })));
    return () => { live = false; };
  }, [path, turn]);
  return { ...state, reload: useCallback(() => setTurn((t) => t + 1), []) };
}

export type Verdict = "kosher" | "not_kosher" | "unverified";
export interface Product {
  id: string; name: string | null; nameAlt: string | null; brand: string | null; size: string | null; ingredients: string | null; origin: string;
  findings: { symbols: { certifier: string | null; description: string; legibility: string }[]; concerns: { ingredient: string; severity: string }[]; summary: string } | null;
  imageId: string | null; needsReview: boolean; flagged: boolean; scanCount: number; lastSeenAt: string;
}
export interface Result { verdict: Verdict; basis: string; reason: string; source: string | null; certifier: string | null; category: string | null; conditions: string | null; date: string | null; nearMatches: string[] }
export interface Detail {
  product: Product; barcodes: string[]; images: string[]; verdicts: { country: string; result: Result }[]; seenIn: { country: string; scans: number }[];
  decisions: { id: number; verdict: Verdict; category: string | null; note: string | null; admin: string | null; certifier: string | null; createdAt: string }[];
  reports: { id: number; message: string; createdAt: string; resolvedAt: string | null }[];
}
export interface Certifier { id: number; slug: string; name: string; symbolDescription: string; country: string; enabled: boolean }
export interface Import { id: number; status: string; sourceDate: string | null; rowCount: number; skipped: number; createdAt: string }
export interface Source { id: number; name: string; country: string; url: string | null; importer: string; imports: Import[] }
export interface Stats {
  since: string; days: number; scans: number; devices: number; queue: number;
  byDay: { day: string; mode: "barcode" | "photo" | "live"; scans: number }[]; byCountry: { country: string; scans: number }[];
  byVerdict: { verdict: Verdict; basis: string; items: number }[]; ai: { purpose: string; model: string; calls: number; cost: number; avg_ms: number }[];
  topUnverified: { id: string; name: string | null; brand: string | null; scanCount: number }[];
}

const regions = new Intl.DisplayNames("en", { type: "region" });
export const country = (c: string) => { try { return regions.of(c) ?? c; } catch { return c; } };
export const when = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
export const num = (n: number) => n.toLocaleString("en-US");
export const title = (p: { name: string | null; brand: string | null }) => [p.brand, p.name].filter(Boolean).join(" · ") || "Unnamed product";
export const REASONS: Record<string, string> = {
  admin_kosher: "Your decision", admin_not_kosher: "Your decision", admin_unverified: "You kept it unverified", listed_kosher: "Published list", listed_not_kosher: "Published list",
  symbol: "Certification symbol", sources_disagree: "Sources disagree", ingredient_conflict: "Symbol or listing, but a non-kosher ingredient was read", lot_restricted: "Listed for certain lots only",
  listing_expired: "The listing has expired", forbidden_ingredient: "A non-kosher ingredient was read", no_evidence: "No evidence found",
};

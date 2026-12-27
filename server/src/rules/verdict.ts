import type { Evidence, ListingEvidence, Result } from "./types.js";

/** Packaging changes, so a symbol seen long ago stops counting. */
export const SYMBOL_MAX_AGE_DAYS = 180;

const day = (d: Date) => d.toISOString().slice(0, 10);

/** The only place that turns evidence into a verdict. The first matching rule wins. */
export function decide(e: Evidence, now = new Date()): Result {
  const base = { concerns: e.concerns, nearMatches: e.nearMatches };
  const blank = { source: null, certifier: null, category: null, conditions: null, date: null };

  // 1. Admin decision. "unverified" also sticks: the admin chose not to rely on other evidence.
  if (e.decision) {
    const d = e.decision;
    return {
      ...base, verdict: d.verdict, basis: "admin", reason: `admin_${d.verdict}`, source: null,
      certifier: d.certifier, category: d.category, conditions: d.note, date: day(d.date),
    };
  }

  const today = day(now);
  const current = e.listings.filter((l) => !l.expiresAt || l.expiresAt >= today);
  const usable = current.filter((l) => !l.lotRestricted);
  const kosher = usable.find((l) => l.status === "kosher");
  // A lot-limited "not kosher" entry is still a warning, so it blocks a green result.
  const notKosher = current.find((l) => l.status === "not_kosher");
  const cutoff = now.getTime() - SYMBOL_MAX_AGE_DAYS * 86_400_000;
  const symbol = e.symbols.find((s) => s.enabled && s.date.getTime() >= cutoff);
  const forbidden = e.concerns.some((c) => c.severity === "forbidden");

  const conflict = (reason: string): Result => ({ ...base, ...blank, verdict: "unverified", basis: "conflict", reason });
  if (notKosher && (kosher || symbol)) return conflict("sources_disagree");
  if ((kosher || symbol) && forbidden) return conflict("ingredient_conflict");

  // 2. Published listing.
  const fromListing = (l: ListingEvidence): Result => ({
    ...base, verdict: l.status, basis: "listing", reason: `listed_${l.status}`, source: l.source,
    certifier: l.certifier, category: l.category, conditions: l.conditions, date: l.sourceDate,
  });
  if (kosher) return fromListing(kosher);
  if (notKosher && !notKosher.lotRestricted) return fromListing(notKosher);

  // 3. Clear symbol from an enabled agency.
  if (symbol) {
    return { ...base, ...blank, verdict: "kosher", basis: "symbol", reason: "symbol", certifier: symbol.certifier, category: symbol.category, date: day(symbol.date) };
  }

  // 4. Unverified, with the most useful explanation available.
  const lot = current.find((l) => l.lotRestricted);
  if (lot) return { ...fromListing(lot), verdict: "unverified", basis: "none", reason: "lot_restricted" };
  const reason = forbidden ? "forbidden_ingredient" : e.listings.length ? "listing_expired" : "no_evidence";
  return { ...base, ...blank, verdict: "unverified", basis: "none", reason };
}

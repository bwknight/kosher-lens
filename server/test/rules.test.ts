import { describe, expect, it } from "vitest";
import { normalizeGtin, isStoreCode } from "../src/rules/gtin.js";
import { identityKey, matchNames, sizeKey, tokens, type Named } from "../src/rules/match.js";
import type { Evidence, ListingEvidence, SymbolEvidence } from "../src/rules/types.js";
import { decide } from "../src/rules/verdict.js";

const now = new Date("2026-12-27T12:00:00Z");
const listing = (o: Partial<ListingEvidence> = {}): ListingEvidence => ({ status: "kosher", source: "List", name: "x", certifier: "OU", category: null, conditions: null, lotRestricted: false, expiresAt: null, sourceDate: "2026-12-01", ...o });
const symbol = (o: Partial<SymbolEvidence> = {}): SymbolEvidence => ({ certifier: "OU", enabled: true, category: null, date: new Date("2026-12-20"), ...o });
const ev = (o: Partial<Evidence> = {}): Evidence => ({ decision: null, listings: [], symbols: [], concerns: [], nearMatches: [], ...o });
const pork = [{ ingredient: "pork", severity: "forbidden" as const }];
const verdict = (e: Partial<Evidence>) => { const r = decide(ev(e), now); return [r.verdict, r.basis, r.reason]; };

describe("decide", () => {
  const decision = (v: "kosher" | "not_kosher" | "unverified") => ({ verdict: v, category: null, certifier: null, note: null, date: now });
  it("puts the admin decision above everything", () => {
    expect(verdict({ decision: decision("not_kosher"), listings: [listing()], symbols: [symbol()] })).toEqual(["not_kosher", "admin", "admin_not_kosher"]);
    expect(verdict({ decision: decision("kosher"), concerns: pork })).toEqual(["kosher", "admin", "admin_kosher"]);
    expect(verdict({ decision: decision("unverified"), symbols: [symbol()] })).toEqual(["unverified", "admin", "admin_unverified"]);
  });
  it("uses a current listing, including on its last day", () => {
    expect(verdict({ listings: [listing()] })).toEqual(["kosher", "listing", "listed_kosher"]);
    expect(verdict({ listings: [listing({ expiresAt: "2026-12-27" })] })[0]).toBe("kosher");
    expect(verdict({ listings: [listing({ status: "not_kosher" })] })).toEqual(["not_kosher", "listing", "listed_not_kosher"]);
  });
  it("ignores an expired listing", () => {
    expect(verdict({ listings: [listing({ expiresAt: "2026-12-26" })] })).toEqual(["unverified", "none", "listing_expired"]);
  });
  it("does not confirm a lot-restricted listing", () => {
    expect(verdict({ listings: [listing({ lotRestricted: true })] })).toEqual(["unverified", "none", "lot_restricted"]);
    expect(verdict({ listings: [listing({ lotRestricted: true, status: "not_kosher" }), listing()] })).toEqual(["unverified", "conflict", "sources_disagree"]);
    expect(verdict({ listings: [listing({ lotRestricted: true, status: "not_kosher" })] })[0]).toBe("unverified");
  });
  it("accepts a recent symbol only from an enabled agency", () => {
    expect(verdict({ symbols: [symbol()] })).toEqual(["kosher", "symbol", "symbol"]);
    expect(verdict({ symbols: [symbol({ enabled: false })] })).toEqual(["unverified", "none", "no_evidence"]);
    expect(verdict({ symbols: [symbol({ date: new Date("2026-01-01") })] })[0]).toBe("unverified");
  });
  it("flags disagreements", () => {
    expect(verdict({ listings: [listing({ status: "not_kosher" })], symbols: [symbol()] })).toEqual(["unverified", "conflict", "sources_disagree"]);
    expect(verdict({ symbols: [symbol()], concerns: pork })).toEqual(["unverified", "conflict", "ingredient_conflict"]);
  });
  it("never says not kosher because of ingredients alone", () => {
    expect(verdict({ concerns: pork })).toEqual(["unverified", "none", "forbidden_ingredient"]);
  });
});

describe("matching", () => {
  const n = (name: string, brand: string | null, size: string | null = null, nameAlt: string | null = null): Named => ({ name, brand, size, nameAlt });
  it("normalises sizes across units and scripts", () => {
    expect(sizeKey("190 ג'")).toBe("190g"); expect(sizeKey('950 מ"ל')).toBe("950ml"); expect(sizeKey("950מל")).toBe("950ml");
    expect(sizeKey("0.5 kg")).toBe("500g"); expect(sizeKey('1 ק"ג')).toBe("1000g"); expect(sizeKey("4 x 100 g")).toBe("4x100g");
    expect(sizeKey("1,5 L")).toBe("1500ml"); expect(sizeKey("no size")).toBeNull();
  });
  it("splits words in Hebrew and Latin scripts", () => {
    expect(tokens("Kellogg's Müsli 500g")).toEqual(["kelloggs", "musli"]);
    expect(tokens('2570088 קפה נמס 190ג')).toEqual(["נמס", "קפה"]);
  });
  it("needs a brand and a name for identity", () => {
    expect(identityKey("Osem", "Osem")).toBeNull(); expect(identityKey(null, "Bamba")).toBeNull();
    expect(identityKey("Osem", "Bamba")).toBe(identityKey("OSEM", "osem bamba"));
  });
  const jacobs = n("ג'ייקובס קפה נמס אינטנס 190ג", "JACOBS DOUWE EGBERTS", null, "Jacobs Monarch Intense 190g");
  it("reads pounds and ounces as one size", () => {
    expect(sizeKey("NET WT 1 LB 2 OZ (18 OZ) (510g)")).toBe("510g"); expect(sizeKey("18 oz")).toBe("510g"); expect(sizeKey("2 lb")).toBe("907g");
  });

  it("matches strictly on brand, words and size", () => {
    expect(matchNames(n("Monarch Intense", "Jacobs", "190 g"), jacobs)).toBe("strict");
    expect(matchNames(n("Monarch Intense", "Jacobs", "95 g"), jacobs)).toBe("near");
    expect(matchNames(n("Monarch Intense", "Jacobs"), jacobs)).toBe("near");
    expect(matchNames(n("Monarch Intense", "Nescafe", "190 g"), jacobs)).not.toBe("strict");
    expect(matchNames(n("Monarch Intense Hazelnut", "Jacobs", "190 g"), jacobs)).toBe("near");
    expect(matchNames(n("Sausages", "Jacobs", "190 g"), jacobs)).toBe("none");
  });
  it("lets a listing without a size cover every size", () => {
    expect(matchNames(n("Cedrata", "Tassoni", "180 ml"), n("Cedrata Tassoni", "Tassoni"))).toBe("strict");
  });
  it("treats different numbers and percentages as different products", () => {
    expect(matchNames(n("Dark 70%", "Lindt", "100g"), n("Dark 85%", "Lindt", "100g"))).not.toBe("strict");
  });
});

describe("barcodes", () => {
  it("checks digits and pads to GTIN-14", () => {
    expect(normalizeGtin("7290000066318")).toBe("07290000066318"); expect(normalizeGtin("7290000066319")).toBeNull();
    expect(normalizeGtin("036000291452")).toBe(normalizeGtin("0036000291452")); expect(normalizeGtin("80148272")).toBe("00000080148272");
    expect(normalizeGtin("abc")).toBeNull(); expect(normalizeGtin("00000000")).toBeNull();
  });
  it("expands UPC-E", () => { expect(normalizeGtin("04252614", "upce")).toBe("00042100005264"); });
  it("recognises in-store codes", () => {
    expect(isStoreCode("02012345678900")).toBe(true); expect(isStoreCode("00212345678900")).toBe(true);
    expect(isStoreCode("04006381333931")).toBe(false); expect(isStoreCode("07290000066318")).toBe(false);
  });
});

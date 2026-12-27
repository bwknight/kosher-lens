export type Verdict = "kosher" | "not_kosher" | "unverified";

export interface IngredientConcern {
  ingredient: string;
  /** forbidden: never kosher (pork, shellfish, carmine). uncertain: depends on its source. */
  severity: "forbidden" | "uncertain";
}

/** What the AI saw. It never contains a verdict. */
export interface Findings {
  symbols: { certifier: string | null; description: string; legibility: "clear" | "partial" | "unclear" }[];
  concerns: IngredientConcern[];
  summary: string;
}

export interface DecisionEvidence {
  verdict: Verdict; category: string | null; certifier: string | null; note: string | null; date: Date;
}

export interface ListingEvidence {
  status: "kosher" | "not_kosher"; source: string; name: string;
  certifier: string | null; category: string | null; conditions: string | null;
  lotRestricted: boolean; expiresAt: string | null; sourceDate: string | null;
}

export interface SymbolEvidence {
  certifier: string; enabled: boolean; category: string | null; date: Date;
}

export interface Evidence {
  /** The latest admin decision, if any. */
  decision: DecisionEvidence | null;
  /** Strict matches published for the shopper's country. */
  listings: ListingEvidence[];
  /** Clear symbols only. */
  symbols: SymbolEvidence[];
  concerns: IngredientConcern[];
  /** Similar listings, never enough for a verdict. */
  nearMatches: string[];
}

export type Basis = "admin" | "listing" | "symbol" | "conflict" | "none";

export interface Result {
  verdict: Verdict;
  basis: Basis;
  /** Machine-readable reason; the app translates it. */
  reason: string;
  source: string | null;
  certifier: string | null;
  category: string | null;
  conditions: string | null;
  date: string | null;
  concerns: IngredientConcern[];
  nearMatches: string[];
}

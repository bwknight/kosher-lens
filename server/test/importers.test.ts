import { describe, expect, it } from "vitest";
import { parseCsv, parseItaly, parseRabbinate } from "../src/importers/index.js";

describe("importers", () => {
  it("reads the Rabbinate register", () => {
    const row = { name4: "שמן קוקוס 950מל", name5: "coconut oil", name3: "OU", name6: "ADAMJEE", name8: "11/12/2027", name9: "06/01/2026", name10: "פרווה | כשר לפסח", description: "סמל" };
    const { rows, skipped } = parseRabbinate([row, { ...row, name11: "L2601V" }, { ...row, name8: "סין" }]);
    expect(skipped).toBe(1);
    expect(rows[0]).toMatchObject({ expiresAt: "2027-12-11", category: "pareve,passover", lotRestricted: false, certifier: "OU" });
    expect(rows[1]!.lotRestricted).toBe(true);
  });
  it("reads the Italian list", () => {
    const base = { marca: "Tassoni", nome: "Cedrata", formato: "", hekhsher: "KLBD", stato: "P", note: "", simbolo: true, codici: ["8005613000005"] };
    const { rows, skipped } = parseItaly([base, { ...base, note: "Stabilimento di Policoro (MT)", codici: undefined }, {}]);
    expect(skipped).toBe(1);
    expect(rows[0]).toMatchObject({ barcode: "08005613000005", category: "pareve", lotRestricted: false });
    expect(rows[0]!.conditions).toContain("KLBD");
    expect(rows[1]).toMatchObject({ barcode: null, lotRestricted: true });
  });
  it("skips bad CSV rows rather than guessing", () => {
    const { rows, skipped } = parseCsv("name,barcode,status,expires_at\nGood,7290000066318,kosher,2027-01-01\nBadCode,123,kosher,\nBadStatus,,maybe,\nBadDate,,kosher,01/02/2027\nNo,,not kosher,\n");
    expect(rows.map((r) => [r.name, r.status])).toEqual([["Good", "kosher"], ["No", "not_kosher"]]);
    expect(skipped).toBe(3);
    expect(() => parseCsv("foo,bar\n1,2\n")).toThrow(/name column/);
  });
});

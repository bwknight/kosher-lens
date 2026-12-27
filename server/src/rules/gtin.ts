/** Expands UPC-E (number system 0 or 1, with check digit) to UPC-A. */
function expandUpcE(c: string): string {
  const [s, a, b, d, e, f, last, chk] = c;
  const body = last! <= "2" ? `${a}${b}${last}0000${d}${e}${f}`
    : last === "3" ? `${a}${b}${d}00000${e}${f}`
    : last === "4" ? `${a}${b}${d}${e}00000${f}`
    : `${a}${b}${d}${e}${f}0000${last}`;
  return `${s}${body}${chk}`;
}

export function validGtin(code: string): boolean {
  if (!/^\d{8}$|^\d{12,14}$/.test(code) || /^0+$/.test(code)) return false;
  const digits = [...code].map(Number);
  const check = digits.pop()!;
  const sum = digits.reverse().reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

/** Returns GTIN-14, or null when the check digit fails. */
export function normalizeGtin(raw: string, symbology?: string): string | null {
  const code = raw.trim();
  if (symbology === "upce" && /^[01]\d{7}$/.test(code)) {
    const full = expandUpcE(code);
    return validGtin(full) ? full.padStart(14, "0") : null;
  }
  return validGtin(code) ? code.padStart(14, "0") : null;
}

/** Codes a shop prints itself (weighed or in-store items) mean different products in different shops. */
export const isStoreCode = (gtin14: string) => /^0(2|02|04)/.test(gtin14);

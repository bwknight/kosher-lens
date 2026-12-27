import { Camera, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, explain, type Lookup, type Product, type Ruling, type Verdict } from "./api";
import type { CameraState } from "./camera";
import { t } from "./i18n";

const PATHS = {
  kosher: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-1.2 14.4-4-4 1.5-1.5 2.5 2.5 5.4-5.6 1.5 1.5-6.9 7.1Z",
  not_kosher: "M7.9 2h8.2L22 7.9v8.2L16.1 22H7.9L2 16.1V7.9L7.9 2Zm.5 5L7 8.4l3.6 3.6L7 15.6 8.4 17l3.6-3.6 3.6 3.6 1.4-1.4-3.6-3.6L17 8.4 15.6 7 12 10.6 8.4 7Z",
  unverified: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 15.8a1.3 1.3 0 1 1 0-2.6 1.3 1.3 0 0 1 0 2.6Zm1.8-6.1c-.7.5-.8.8-.8 1.6h-2c0-1.7.6-2.4 1.6-3.1.8-.6 1-.9 1-1.5 0-.8-.6-1.3-1.5-1.3-1 0-1.6.6-1.7 1.6h-2C8.500 6.800 10 5.500 12.100 5.500c2.200 0 3.600 1.300 3.600 3.100 0 1.500-.8 2.300-1.900 3.100Z",
};
const Mark = ({ name }: { name: keyof typeof PATHS }) => <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>;

const TITLES: Record<Verdict, string> = { kosher: "Kosher", not_kosher: "Not kosher", unverified: "Unverified" };
/** A verdict this version does not know is never shown as kosher. */
const known = (v: string): Verdict => (v in TITLES ? (v as Verdict) : "unverified");
export const titleOf = (p: Product) => [p.brand, p.name].filter(Boolean).join(" · ") || t("Unknown product");

export function VerdictTag({ verdict, className = "", checking }: { verdict: string; className?: string; checking?: boolean }) {
  const v = known(verdict);
  return <span className={`verdict ${v} ${className}`}><Mark name={v} /><span>{checking ? t("Checking symbol") : t(TITLES[v])}</span></span>;
}

function explanation(reason: string): string {
  switch (reason) {
    case "admin_kosher": case "admin_not_kosher": return t("Checked by our team.");
    case "admin_unverified": return t("Our team looked at this product and couldn't confirm it.");
    case "listed_kosher": return t("Listed as kosher by a kashrut organization.");
    case "listed_not_kosher": return t("Listed as not kosher by a kashrut organization.");
    case "symbol": return t("A recognized kosher symbol was read on the package.");
    case "sources_disagree": return t("Our sources disagree about this product.");
    case "ingredient_conflict": return t("A non-kosher ingredient was read on this package, despite other signs that it's kosher.");
    case "lot_restricted": return t("Only certain lots of this product are listed. Check the lot details below.");
    case "listing_expired": return t("This product was listed, but the listing has expired.");
    case "forbidden_ingredient": return t("A non-kosher ingredient was read on this package.");
    default: return t("We found no certification for this product. It has been sent for review.");
  }
}
const CATEGORIES: Record<string, string> = { meat: "Meat", dairy: "Dairy", pareve: "Pareve", fish: "Fish", passover: "Kosher for Passover", "passover-kitniyot": "Kosher for Passover (kitniyot)" };

/** A card over the page. `under` hides it while another card is on top, without losing its state. */
export function Dialog({ title, children, onClose, under }: { title: string; children: ReactNode; onClose: () => void; under?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} className={under ? "under" : ""} aria-labelledby="heading" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
    <div className="card"><button className="close" aria-label={t("Close")} onClick={onClose}><X /></button><h2 id="heading">{title}</h2>{children}</div></dialog>;
}

function Details({ r }: { r: Ruling }) {
  const rows: [string, string | null][] = [
    ["Certified by", r.certifier], ["Category", r.category && r.category.split(",").map((c) => t(CATEGORIES[c] ?? c)).join(", ")],
    ["Source", r.source], ["Date", r.date], ["Conditions", r.conditions], ["Ingredients to check", r.concerns.map((c) => c.ingredient).join(", ")],
    ["Similar products on kosher lists (not a match)", known(r.verdict) === "unverified" ? r.nearMatches.join("\n") : null],
  ];
  return <dl>{rows.map(([k, v]) => v && <div key={k}><dt>{t(k)}</dt><dd dir="auto">{v}</dd></div>)}</dl>;
}

export function ResultSheet({ lookup, country, onClose, onFresh, onPhoto }: { lookup: Lookup; country: string; onClose: () => void; onFresh: (l: Lookup) => void; onPhoto?: () => void }) {
  const [r, setResult] = useState(lookup.result);
  const [report, setReport] = useState<"no" | "open" | "sending" | "sent">("no");
  const [message, setMessage] = useState(""), [error, setError] = useState("");
  useEffect(() => {
    // A result opened from history or a live badge may have changed since.
    let on = true;
    api.product(lookup.product.id, country).then((l) => { if (on) { setResult(l.result); onFresh({ ...lookup, result: l.result }); } }, () => {});
    return () => { on = false; };
  }, []);
  const verdict = known(r.verdict);
  const sendReport = async () => {
    setReport("sending"); setError("");
    try { await api.report(lookup.product.id, message.trim().slice(0, 1000)); setReport("sent"); } catch (err) { setError(explain(err)); setReport("open"); }
  };
  return (
    <Dialog onClose={onClose} title={t("Result")}>
      <p className={`ruling ${verdict}`}>{t(TITLES[verdict])}</p>
      <div className="product"><h3 dir="auto">{titleOf(lookup.product)}</h3>{lookup.product.size && <p dir="auto">{lookup.product.size}</p>}</div>
      <p>{explanation(r.reason)}</p>
      {lookup.needsSymbolPhoto && verdict === "unverified" && <p>{t("Add a photo of the side with the kosher symbol for a better answer.")}</p>}
      <Details r={r} />
      {onPhoto && verdict === "unverified" && <button className="primary" onClick={onPhoto}><Camera />{t("Take a photo of the package")}</button>}
      {report === "no" && <button className="link" onClick={() => setReport("open")}>{t("Report a wrong result")}</button>}
      {(report === "open" || report === "sending") && <div className="report">
        <textarea rows={3} maxLength={1000} aria-label={t("What is wrong?")} placeholder={t("What is wrong?")} value={message} onChange={(e) => setMessage(e.target.value)} />
        <button disabled={!message.trim() || report === "sending"} onClick={sendReport}>{t("Send")}</button>
        {error && <p role="alert" className="error">{error}</p>}
      </div>}
      {report === "sent" && <p role="status">{t("Thank you. We'll review it.")}</p>}
      <p className="muted small">{t("Always check the symbol on the package yourself. Certification can change.")}</p>
    </Dialog>
  );
}

export function CameraProblem({ state, retry, hint }: { state: CameraState; retry: () => void; hint?: string }) {
  if (state === "ready") return null;
  if (state === "starting") return <div className="problem"><p>{t("Starting camera")}</p></div>;
  return <div className="problem" role="alert"><h2>{t("Camera not available")}</h2>
    <p>{state === "denied" ? t("Allow camera access for this site in your browser, then try again.") : t("No camera was found on this device.")}</p>
    {hint && <p>{hint}</p>}<button onClick={retry}>{t("Try again")}</button></div>;
}

export const PrivacyText = () => <>
  <p>{t("Photos and live camera frames are sent to our server and to Anthropic, an AI company, to read product names, ingredients and kosher symbols.")}</p>
  <p>{t("Product photos are kept on our server for review. Anthropic may keep them for up to 30 days. Location data is removed.")}</p>
  <p>{t("You don't need an account. Scans are linked only to a random ID for this browser. Avoid photographing people.")}</p>
</>;

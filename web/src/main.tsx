import { useCallback, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Lookup } from "./api";
import { getLang, setLang, t, type Lang } from "./i18n";
import { BarcodeMode, LiveMode, PhotoMode } from "./modes";
import { initialSettings, load, MARKETS, remember as addEntry, save, type Entry, type Settings } from "./store";
import "./style.css";
import { Icon, PrivacyText, ResultSheet, titleOf, VerdictTag } from "./ui";

const TABS = [["barcode", "Barcode"], ["photo", "Photo"], ["live", "Live shelf"], ["history", "History"], ["settings", "Settings"]] as const;
type Tab = (typeof TABS)[number][0];

function App() {
  const [settings, setSettings] = useState(initialSettings);
  const [tab, setTab] = useState<Tab>("barcode");
  const [history, setHistory] = useState(() => load<Entry[]>("history", []));
  const [open, setOpen] = useState<{ lookup: Lookup; barcode?: string } | null>(null);
  const [photoFor, setPhotoFor] = useState<string>();
  setLang(settings.lang);

  const change = (s: Partial<Settings>) => setSettings((old) => { const next = { ...old, ...s }; save("settings", next); return next; });
  const store = (f: (h: Entry[]) => Entry[]) => setHistory((h) => { const next = f(h); save("history", next); return next; });
  const remember = useCallback((l: Lookup) => store((h) => addEntry(h, l)), []);
  const go = (next: Tab) => { setPhotoFor(undefined); setTab(next); };
  const mode = { country: settings.country, paused: !!open, remember, show: (lookup: Lookup, barcode?: string) => setOpen({ lookup, barcode }) };
  const ask = (tab === "photo" || tab === "live") && !settings.aiConsent;

  return <>
    {ask && <main className="page"><h1>{t("Before you use the camera")}</h1><PrivacyText />
      <button className="primary" onClick={() => change({ aiConsent: true })}>{t("Agree and continue")}</button><p className="muted small">{t("Barcode scanning works without this.")}</p></main>}
    {tab === "barcode" && <BarcodeMode {...mode} />}
    {!ask && tab === "photo" && <PhotoMode {...mode} barcode={photoFor} />}
    {!ask && tab === "live" && <LiveMode {...mode} />}
    {tab === "history" && <main className="page"><div className="head"><h1>{t("History")}</h1>{history.length > 0 && <button className="link" onClick={() => store(() => [])}>{t("Clear")}</button>}</div>
      {!history.length && <p className="muted">{t("No scans yet")}. {t("Products you scan appear here.")}</p>}
      <ul className="history">{history.map((e) => <li key={e.lookup.product.id}><button onClick={() => setOpen({ lookup: e.lookup })}>
        <span className="what"><span dir="auto">{titleOf(e.lookup.product)}</span><small className="muted">{new Date(e.date).toLocaleString(getLang(), { dateStyle: "medium", timeStyle: "short" })}</small></span>
        <VerdictTag verdict={e.lookup.result.verdict} /></button></li>)}</ul></main>}
    {tab === "settings" && <main className="page"><h1>{t("Settings")}</h1>
      <label className="field">{t("Country")}<select value={settings.country} onChange={(e) => change({ country: e.target.value })}>
        {MARKETS.map((m) => <option key={m} value={m}>{new Intl.DisplayNames([getLang()], { type: "region" }).of(m)}</option>)}</select></label>
      <p className="muted small">{t("Published kosher lists apply only in their own country, so choose where you are shopping.")}</p>
      <label className="field">{t("Language")}<select value={settings.lang} onChange={(e) => change({ lang: e.target.value as Lang })}><option value="en">English</option><option value="he">עברית</option></select></label>
      <h2>{t("Privacy")}</h2><PrivacyText />
      <label className="field">{t("Allow photo and live scanning")}<input type="checkbox" checked={settings.aiConsent} onChange={(e) => change({ aiConsent: e.target.checked })} /></label>
      <h2>{t("Sources")}</h2>
      <p><a href="https://world.openfoodfacts.org" target="_blank" rel="noreferrer">{t("Product names: Open Food Facts (ODbL)")}</a></p>
      <p><a href="https://data.gov.il/he/datasets/rabanot/mazon" target="_blank" rel="noreferrer">{t("Israel: Chief Rabbinate open data")}</a></p></main>}
    <nav>{TABS.map(([id, label]) => <button key={id} aria-current={tab === id ? "page" : undefined} onClick={() => go(id)}><Icon name={id} />{t(label)}</button>)}</nav>
    {open && <ResultSheet key={open.lookup.product.id} lookup={open.lookup} country={settings.country} onClose={() => setOpen(null)}
      // Refreshes a history row in place without moving it to the top.
      onFresh={(l) => store((h) => h.map((e) => (e.lookup.product.id === l.product.id ? { ...e, lookup: l } : e)))}
      onPhoto={tab === "barcode" || tab === "live" ? () => { const code = open.barcode; setOpen(null); setPhotoFor(code); setTab("photo"); } : undefined} />}
  </>;
}
createRoot(document.getElementById("root")!).render(<App />);

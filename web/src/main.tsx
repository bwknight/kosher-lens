import "@fontsource-variable/manrope";
import { Barcode, Camera, ChevronDown, ChevronRight, CircleHelp, Grip, History, LayoutGrid, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { Lookup } from "./api";
import { getLang, setLang, t, type Lang } from "./i18n";
import { BarcodeMode, LiveMode, ManualEntry, PhotoMode } from "./modes";
import { initialSettings, load, MARKETS, remember as addEntry, save, type Entry, type Settings } from "./store";
import "./style.css";
import { Dialog, PrivacyText, ResultSheet, titleOf, VerdictTag } from "./ui";

const SCREENS = { barcode: "Scan barcode", photo: "Take a photo", shelf: "Shelf mode", manual: "Enter barcode", history: "History", help: "How it works", privacy: "Sources & privacy" };
type Screen = keyof typeof SCREENS;
const MODES: [Screen, string][] = [["barcode", "Barcode"], ["photo", "Photo"], ["shelf", "Shelf"]];

/** The open card lives in the address, so the phone's back button closes it instead of leaving the app. */
function useScreen(onChange: () => void) {
  const read = () => { const s = location.hash.slice(1); return s in SCREENS ? (s as Screen) : null; };
  const [screen, setScreen] = useState(read);
  const pushed = useRef(false);
  useEffect(() => {
    const f = () => { const s = read(); if (!s) pushed.current = false; setScreen(s); onChange(); };
    addEventListener("hashchange", f);
    return () => removeEventListener("hashchange", f);
  }, []);
  const go = (s: Screen) => { if (screen) location.replace(`#${s}`); else { pushed.current = true; location.hash = s; } };
  const close = () => { if (pushed.current) history.back(); else location.replace("#"); };
  return { screen, go, close };
}

const flag = (country: string) => String.fromCodePoint(...[...country].map((c) => 0x1f1a5 + c.charCodeAt(0)));

function App() {
  const [settings, setSettings] = useState(initialSettings);
  const [entries, setEntries] = useState(() => load<Entry[]>("history", []));
  const [open, setOpen] = useState<{ lookup: Lookup; barcode?: string } | null>(null);
  const [photoFor, setPhotoFor] = useState<string>();
  const { screen, go, close } = useScreen(() => setOpen(null));
  setLang(settings.lang);

  const change = (s: Partial<Settings>) => setSettings((old) => { const next = { ...old, ...s }; save("settings", next); return next; });
  const store = (f: (h: Entry[]) => Entry[]) => setEntries((h) => { const next = f(h); save("history", next); return next; });
  const remember = useCallback((l: Lookup) => store((h) => addEntry(h, l)), []);
  const start = (s: Screen, barcode?: string) => { setPhotoFor(barcode); go(s); };
  const region = new Intl.DisplayNames([getLang()], { type: "region" });
  const mode = { country: settings.country, paused: !!open, remember, show: (lookup: Lookup, barcode?: string) => setOpen({ lookup, barcode }) };
  const scanning = MODES.some(([m]) => m === screen);
  const ask = (screen === "photo" || screen === "shelf") && !settings.aiConsent;
  const row = (s: Screen, label: string, icon: ReactNode) => <button className="row" onClick={() => start(s)}>{icon}{t(label)}<ChevronRight className="next" /></button>;

  return <>
    <header>
      <strong className="logo">KosherLens</strong>
      <select className="language" aria-label={t("Language")} value={settings.lang} onChange={(e) => change({ lang: e.target.value as Lang })}><option value="en" lang="en">English</option><option value="he" lang="he">עברית</option></select>
      <button className="round" aria-label={t("History")} onClick={() => start("history")}><History /></button>
      <button className="round" aria-label={t("How it works")} onClick={() => start("help")}><CircleHelp /></button>
    </header>
    <main>
      <div className="country"><span aria-hidden="true">{flag(settings.country)}</span>
        <select aria-label={t("Country")} value={settings.country} onChange={(e) => change({ country: e.target.value })}>{MARKETS.map((m) => <option key={m} value={m}>{region.of(m)}</option>)}</select><ChevronDown /></div>
      <div className="hero"><h1>{t("Is it\nkosher?")}</h1><img src="/basket.webp" alt="" width="540" height="540" /></div>
      <div className="tiles">
        <button className="primary" onClick={() => start("barcode")}><Barcode />{t("Scan barcode")}</button>
        <button className="mint" onClick={() => start("photo")}><Camera />{t("Take photo")}</button>
        <button className="peach" onClick={() => start("shelf")}><LayoutGrid />{t("Shelf mode")}</button>
      </div>
      {row("manual", "Enter barcode manually", <Grip />)}
      {row("history", "History", <History />)}
      {row("privacy", "Sources & privacy", <ShieldCheck />)}
      <footer>{t("Always check the symbol on the package yourself. Certification can change.")}</footer>
    </main>

    {screen && <Dialog key={scanning ? "scan" : screen} title={ask ? t("Before you use the camera") : t(SCREENS[screen])} onClose={close} under={!!open}>
      <p className="soft">{region.of(settings.country)}</p>
      {ask && <><PrivacyText /><button className="primary" onClick={() => change({ aiConsent: true })}>{t("Agree and continue")}</button><p className="soft">{t("Barcode scanning works without this.")}</p></>}
      {screen === "barcode" && <BarcodeMode {...mode} />}
      {!ask && screen === "photo" && <PhotoMode {...mode} barcode={photoFor} />}
      {!ask && screen === "shelf" && <LiveMode {...mode} />}
      {scanning && <div className="modes">{MODES.map(([m, label]) => <button key={m} aria-current={m === screen ? "page" : undefined} onClick={() => start(m)}>{t(label)}</button>)}</div>}
      {screen === "barcode" && <button className="white" onClick={() => start("manual")}>{t("Enter barcode manually")}</button>}
      {screen === "manual" && <ManualEntry {...mode} />}
      {screen === "history" && (entries.length ? <>
        <ul className="history">{entries.map((e) => <li key={e.lookup.product.id}><button onClick={() => setOpen({ lookup: e.lookup })}>
          <span className="what"><span dir="auto">{titleOf(e.lookup.product)}</span><small>{new Date(e.date).toLocaleString(getLang(), { dateStyle: "medium", timeStyle: "short" })}</small></span>
          <VerdictTag verdict={e.lookup.result.verdict} /></button></li>)}</ul>
        <button className="white" onClick={() => store(() => [])}>{t("Clear")}</button>
      </> : <><p>{t("Products you scan appear here.")}</p><button className="primary" onClick={() => start("barcode")}>{t("Scan barcode")}</button></>)}
      {screen === "help" && <>
        <VerdictTag verdict="kosher" /><p>{t("A kosher agency's symbol was read clearly on the package, a kashrut organization lists the product in your country, or our team approved it.")}</p>
        <VerdictTag verdict="not_kosher" /><p>{t("Our team or a kashrut organization marked the product as not kosher.")}</p>
        <VerdictTag verdict="unverified" /><p>{t("We couldn't confirm it either way. Our team reviews these products.")}</p>
        <p>{t("Published kosher lists apply only in their own country, so choose where you are shopping.")}</p>
        <p className="soft">{t("Always check the symbol on the package yourself. Certification can change.")}</p>
        <button className="white" onClick={() => start("privacy")}>{t("Sources & privacy")}</button></>}
      {screen === "privacy" && <>
        <PrivacyText />
        <label className="toggle">{t("Allow photo and live scanning")}<input type="checkbox" checked={settings.aiConsent} onChange={(e) => change({ aiConsent: e.target.checked })} /></label>
        <h3>{t("Sources")}</h3>
        <a href="https://world.openfoodfacts.org" target="_blank" rel="noreferrer">{t("Product names: Open Food Facts (ODbL)")}</a>
        <a href="https://data.gov.il/he/datasets/rabanot/mazon" target="_blank" rel="noreferrer">{t("Israel: Chief Rabbinate open data")}</a></>}
    </Dialog>}
    {open && <ResultSheet key={open.lookup.product.id} lookup={open.lookup} country={settings.country} onClose={() => setOpen(null)}
      // Refreshes a history row in place without moving it to the top.
      onFresh={(l) => store((h) => h.map((e) => (e.lookup.product.id === l.product.id ? { ...e, lookup: l } : e)))}
      onPhoto={screen !== "photo" ? () => { const code = open.barcode; setOpen(null); start("photo", code); } : undefined} />}
  </>;
}
createRoot(document.getElementById("root")!).render(<App />);

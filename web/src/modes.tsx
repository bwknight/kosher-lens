import { BadgeCheck, Camera, Images, List, Package, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, explain, ApiError, type Lookup, type Rect } from "./api";
import { Badges } from "./badges";
import { every, grayFrame, jpeg, useCamera } from "./camera";
import { t } from "./i18n";
import { MotionTracker } from "./motion";
import { readCodes } from "./scanner";
import { CameraProblem, titleOf, VerdictTag } from "./ui";

export interface ModeProps { country: string; paused: boolean; show: (l: Lookup, barcode?: string) => void; remember: (l: Lookup) => void }

function useLookup({ country, show, remember }: ModeProps) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const look = async (code: string, format?: string) => {
    setBusy(true); setError("");
    try { const l = await api.barcode(code, country, format); remember(l); show(l, code); } catch (err) { setError(explain(err)); }
    setBusy(false);
  };
  return { busy, error, look };
}

export function ManualEntry(props: ModeProps) {
  const [code, setCode] = useState("");
  const { busy, error, look } = useLookup(props);
  return <form className="stack" onSubmit={(e) => { e.preventDefault(); void look(code); }}>
    <label className="stack tight">{t("Number below the barcode")}
      <input inputMode="numeric" autoComplete="off" dir="ltr" maxLength={14} placeholder={t("8, 12, 13 or 14 digits")} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} /></label>
    <button className="primary" disabled={code.length < 8 || busy}>{t("Check product")}</button>
    {error && <p role="alert" className="error">{error}</p>}
  </form>;
}

export function BarcodeMode(props: ModeProps) {
  const { country, paused } = props;
  const { video, state, retry } = useCamera();
  const { busy, error, look } = useLookup(props);
  const handled = useRef({ code: "", at: 0 });

  useEffect(() => {
    if (state !== "ready" || paused || busy) return;
    let last = "";
    return every(150, async () => {
      const found = (await readCodes(video.current!))[0];
      if (!found) { last = ""; return; }
      // The barcode just handled is ignored until it has been out of view for a moment.
      if (found.code === handled.current.code && Date.now() - handled.current.at < 1500) { handled.current.at = Date.now(); return; }
      // Two equal readings in a row, because a single one can be a misread.
      if (found.code !== last) { last = found.code; return; }
      handled.current = { code: found.code, at: Date.now() };
      await look(found.code, found.format);
    });
  }, [state, paused, busy, country]);
  useEffect(() => { if (!paused) handled.current.at = Date.now(); }, [paused]);

  return <>
    <div className="lens">
      <video ref={video} playsInline muted aria-label={t("Align barcode in frame")} />
      {state === "ready" && <><div className="aim" /><p className="hint">{t("Align barcode in frame")}</p></>}
      <CameraProblem state={state} retry={retry} hint={t("You can also enter the barcode by hand.")} />
    </div>
    {error ? <p role="alert" className="error">{error}</p> : <p className="soft">{t("Keep both ends of the barcode visible, with space around them.")}</p>}
  </>;
}

const STEPS = ["1. Photograph the front of the package.", "2. Photograph the kosher symbol up close.", "3. Photograph the ingredients (optional).", "Ready to check."];

export function PhotoMode({ country, show, remember, barcode }: ModeProps & { barcode?: string }) {
  const [photos, setPhotos] = useState<{ blob: Blob; url: string }[]>([]);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const kept = useRef(photos); kept.current = photos;
  useEffect(() => () => kept.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  const add = async (files: FileList | null) => {
    setError("");
    const ready: typeof photos = [];
    for (const f of [...(files ?? [])].slice(0, 3 - photos.length)) {
      try {
        // Drawing the picture again shrinks the upload and drops its location data before it leaves the phone.
        const bmp = await createImageBitmap(f, { imageOrientation: "from-image" });
        const blob = await jpeg(bmp, bmp.width, bmp.height, 2576, 0.88);
        bmp.close();
        ready.push({ blob, url: URL.createObjectURL(blob) });
      } catch { setError(explain(new ApiError("bad_image"))); }
    }
    setPhotos((p) => [...p, ...ready].slice(0, 3));
  };
  const remove = (i: number) => { URL.revokeObjectURL(photos[i]!.url); setPhotos(photos.filter((_, k) => k !== i)); };
  const check = async () => {
    setBusy(true); setError("");
    try {
      const l = await api.photo(photos.map((p) => p.blob), country, barcode);
      remember(l); show(l);
      // Keep the pictures when a close-up of the symbol could still improve the answer.
      if (l.result.verdict !== "unverified" || photos.length === 3) { photos.forEach((p) => URL.revokeObjectURL(p.url)); setPhotos([]); }
    } catch (err) { setError(explain(err)); }
    setBusy(false);
  };
  const full = photos.length >= 3 || busy;
  const picker = (label: string, icon: ReactNode, extra: object, primary: boolean) => (
    <label className={`button ${primary ? "primary" : "white"} ${full ? "disabled" : ""}`}>{icon}{t(label)}
      <input type="file" accept="image/*" disabled={full} {...extra} onChange={(e) => { void add(e.target.files); e.target.value = ""; }} /></label>
  );
  return <>
    <p><b>{t(STEPS[photos.length]!)}</b></p>
    <div className="slots">{[<Package />, <BadgeCheck />, <List />].map((icon, i) => <div key={i} className="slot">
      {photos[i] ? <><img src={photos[i]!.url} alt="" /><button aria-label={t("Remove photo")} disabled={busy} onClick={() => remove(i)}><X /></button></> : icon}
    </div>)}</div>
    {picker("Take photo", <Camera />, { capture: "environment" }, !photos.length)}
    {picker("Choose photos", <Images />, { multiple: true }, false)}
    {photos.length > 0 && <button className="primary" disabled={busy} onClick={check}>{busy ? t("Reading the package") : t("Check product")}</button>}
    {error && <p role="alert" className="error">{error}</p>}
  </>;
}

export function LiveMode({ country, paused, show, remember }: ModeProps) {
  const { video, state, retry } = useCamera();
  const view = useRef<HTMLDivElement>(null);
  const badges = useRef(new Badges());
  const [shown, setShown] = useState<{ lookup: Lookup; rect: Rect }[]>([]);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");

  useEffect(() => {
    if (state !== "ready" || paused) return;
    // Everything below belongs to this run. Late answers are dropped once it ends.
    let on = true, sending = false, nextSend = 0, n = 0;
    const scan = uuid(), tracker = new MotionTracker(), codes = new Set<string>(), polling = new Set<string>(), v = video.current!, b = badges.current;
    b.clear();

    /** Waits for the second check of a symbol, then updates the badge. */
    const poll = async (id: string) => {
      if (polling.has(id)) return;
      polling.add(id);
      for (let i = 0; i < 12 && on; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        const l = on ? await api.product(id, country).catch(() => null) : null;
        if (!l || !on) continue;
        b.update(l);
        if (!l.checking) { remember(l); break; }
      }
      polling.delete(id);
    };
    const send = async () => {
      sending = true; setBusy(true); nextSend = Date.now() + 2000;
      const at = b.offset;
      try {
        const items = await api.frame(await jpeg(v, v.videoWidth, v.videoHeight, 1920, 0.8), country, scan);
        if (!on) return;
        setError("");
        b.apply(items, at);
        for (const { box: _, ...l } of items) { remember(l); if (l.checking) void poll(l.product.id); }
      } catch (err) {
        if (!on) return;
        setError(explain(err));
        nextSend = Date.now() + 10_000; // Give a struggling server or connection time to recover.
      } finally { sending = false; if (on) setBusy(false); }
    };
    const stopMotion = every(70, () => {
      if (!v.videoWidth) return;
      const r = tracker.read(grayFrame(v));
      if (r.cut) b.clear(); else b.move(r.dx, r.dy);
      setShown(b.visible());
      if (!sending && r.steady && r.changed && Date.now() >= nextSend) { tracker.markSent(); void send(); }
    });
    const stopCodes = every(600, async () => {
      const at = b.offset;
      for (const c of await readCodes(v)) {
        if (codes.has(c.code)) continue;
        codes.add(c.code);
        api.barcode(c.code, country, c.format, scan).then((l) => { if (on) { b.add(l, c.box, at); remember(l); } }, (err) => { if (err.code === "offline") codes.delete(c.code); });
      }
    });
    return () => { on = false; stopMotion(); stopCodes(); setShown([]); setBusy(false); };
  }, [state, paused, country]);

  // The video fills the view and is cropped, so frame positions are mapped the same way.
  const place = (r: Rect) => {
    const v = video.current, box = view.current;
    if (!v?.videoWidth || !box) return null;
    const k = Math.max(box.clientWidth / v.videoWidth, box.clientHeight / v.videoHeight), w = v.videoWidth * k, h = v.videoHeight * k;
    const x = (box.clientWidth - w) / 2 + (r.x + r.width / 2) * w, y = (box.clientHeight - h) / 2 + (r.y + r.height / 2) * h;
    if (x < 0 || y < 0 || x > box.clientWidth || y > box.clientHeight) return null;
    // Near an edge, the badge moves inwards so that all of it can be read.
    return { left: Math.max(88, Math.min(box.clientWidth - 88, x)), top: Math.max(44, Math.min(box.clientHeight - 44, y)) };
  };
  return (
    <div className="lens tall" ref={view}>
        <video ref={video} playsInline muted aria-label={t("Live shelf")} />
        {shown.map(({ lookup: l, rect }) => {
          const at = place(rect);
          return at && <button key={l.product.id} className="badge" style={at} onClick={() => show(l)}>
            <VerdictTag verdict={l.result.verdict} checking={l.checking} /><span className="name" dir="auto">{titleOf(l.product)}</span></button>;
        })}
        {state === "ready" && <p className="hint" role="status">{error || t(shown.length ? "Move closer to read small symbols" : "Move slowly along the shelf")}{busy && <i className="pulse" />}</p>}
        <CameraProblem state={state} retry={retry} />
    </div>
  );
}

const uuid = () => crypto.randomUUID();

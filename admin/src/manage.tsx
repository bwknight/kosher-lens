import { useState, type FormEvent } from "react";
import { api, country, num, title, useLoad, when, type Certifier, type Import, type Source } from "./api";

export function Reports() {
  const { data, error, reload } = useLoad<{ report: { id: number; message: string; createdAt: string }; product: { id: string; name: string | null; brand: string | null } }[]>("/reports");
  const [failed, setFailed] = useState("");
  return <>
    <h1>User reports</h1>
    {(error || failed) && <p className="error">{error || failed}</p>}
    {data?.length === 0 && <p className="card muted">No open reports.</p>}
    <ul className="rows">{data?.map(({ report: r, product: p }) => <li key={r.id} className="line card"><span className="grow"><a href={`#/product/${p.id}`} dir="auto">{title(p)}</a><span dir="auto">{r.message}</span><span className="muted">{when(r.createdAt)}</span></span><button onClick={() => api(`/reports/${r.id}/resolve`, {}).then(reload, (e: Error) => setFailed(e.message))}>Mark resolved</button></li>)}</ul>
  </>;
}

export function Agencies() {
  const { data, error, reload } = useLoad<Certifier[]>("/certifiers");
  const [failed, setFailed] = useState("");
  const toggle = (c: Certifier) => api(`/certifiers/${c.id}`, { enabled: !c.enabled }, "PATCH").then(() => { setFailed(""); reload(); }, (e: Error) => setFailed(e.message));
  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget, f = Object.fromEntries(new FormData(form)) as Record<string, string>;
    try { await api("/certifiers", { ...f, country: f.country!.toUpperCase(), enabled: true }); form.reset(); setFailed(""); reload(); } catch (err) { setFailed((err as Error).message); }
  }
  return <>
    <h1>Agencies</h1>
    <p className="muted">A clear symbol from an agency that is switched on shows as kosher. Switching one off takes effect on the next scan. It doesn't affect published lists or your own decisions.</p>
    {(error || failed) && <p className="error" role="alert">{error || failed}</p>}
    <div className="card scroll"><table><thead><tr><th>Accepted</th><th>Agency</th><th>Country</th><th>Symbol the AI looks for</th></tr></thead>
      <tbody>{data?.map((c) => <tr key={c.id}><td><input type="checkbox" role="switch" checked={c.enabled} onChange={() => toggle(c)} aria-label={`Accept ${c.name}`} /></td><td>{c.name}</td><td>{country(c.country)}</td><td dir="auto">{c.symbolDescription}</td></tr>)}</tbody></table></div>
    <form className="card stack" onSubmit={add}>
      <h2>Add an agency</h2>
      <div className="pair"><label>Name<input name="name" required maxLength={200} /></label><label>Short name<input name="slug" required pattern="[a-z0-9\-]{2,40}" title="Lowercase letters, digits and hyphens" /></label><label>Country code<input name="country" required pattern="[A-Za-z]{2}" title="Two letters, such as DE" /></label></div>
      <label>Describe the symbol exactly<input name="symbolDescription" required minLength={5} maxLength={500} /></label>
      <div><button className="primary">Add agency</button></div>
    </form>
  </>;
}

interface ListRow { name: string; name_alt: string; brand: string; size: string; barcode: string; status: string; certifier: string; lot_restricted: boolean }
interface Preview { import: Import; source: Source; live: Import | null; lotRestricted: number; added: { count: number; sample: ListRow[] }; removed: { count: number; sample: ListRow[] } }

export function Lists() {
  const { data, error, reload } = useLoad<Source[]>("/sources");
  const [open, setOpen] = useState<number | null>(null), [busy, setBusy] = useState<number | null>(null), [failed, setFailed] = useState("");
  async function load(s: Source, body: object) {
    setBusy(s.id); setFailed("");
    try { setOpen((await api<{ importId: number }>(`/sources/${s.id}/import`, body)).importId); reload(); } catch (e) { setFailed(`${s.name}: ${(e as Error).message}`); }
    setBusy(null);
  }
  async function upload(e: FormEvent<HTMLFormElement>, s: Source) {
    e.preventDefault(); const f = new FormData(e.currentTarget);
    await load(s, { csv: await (f.get("file") as File).text(), sourceDate: f.get("date") });
  }
  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget, f = Object.fromEntries(new FormData(form)) as Record<string, string>;
    try { await api("/sources", { name: f.name, country: f.country!.toUpperCase(), url: f.url || null }); form.reset(); setFailed(""); reload(); } catch (err) { setFailed((err as Error).message); }
  }
  return <>
    <h1>Published lists</h1>
    <p className="muted">New data is held for your approval. A list applies only to shoppers in its own country.</p>
    {(error || failed) && <p className="error" role="alert">{error || failed}</p>}
    {open !== null && <Review id={open} close={() => { setOpen(null); reload(); }} />}
    {data?.map((s) => {
      const live = s.imports.find((i) => i.status === "published"), pending = s.imports.find((i) => i.status === "pending");
      return <section key={s.id} className="card stack">
        <div className="line"><span className="grow"><strong>{s.name}</strong><span className="muted">{country(s.country)} · {live ? `${num(live.rowCount)} entries live, list dated ${live.sourceDate ? when(live.sourceDate) : "unknown"}` : "Nothing published yet"}</span>{s.url && <a href={s.url} target="_blank" rel="noreferrer">Open source</a>}</span>
          {pending && <button className="primary" onClick={() => setOpen(pending.id)}>Review {num(pending.rowCount)} entries</button>}
          {s.importer !== "csv" && <button disabled={busy !== null} onClick={() => load(s, {})}>{busy === s.id ? "Fetching…" : "Fetch latest"}</button>}</div>
        {s.importer === "csv" && <form className="line" onSubmit={(e) => upload(e, s)}><input type="file" name="file" accept=".csv,text/csv" required aria-label="CSV file" /><label className="inline">List date <input type="date" name="date" required /></label><button disabled={busy !== null}>{busy === s.id ? "Uploading…" : "Upload CSV"}</button></form>}
      </section>;
    })}
    <form className="card stack" onSubmit={add}>
      <h2>Add a list to upload by CSV</h2>
      <div className="pair"><label>Organization or list name<input name="name" required minLength={2} /></label><label>Country code<input name="country" required pattern="[A-Za-z]{2}" title="Two letters, such as GB" /></label><label>Website (optional)<input name="url" type="url" /></label></div>
      <p className="muted small">CSV columns: name (required), name_alt, brand, size, barcode, status (kosher or not_kosher), certifier, category, conditions, expires_at (YYYY-MM-DD), lot_restricted (yes or no). Rows with errors are skipped and counted. Only upload lists you may reuse.</p>
      <div><button className="primary">Add list</button></div>
    </form>
  </>;
}

function Review({ id, close }: { id: number; close: () => void }) {
  const { data: p, error } = useLoad<Preview>(`/imports/${id}`);
  const [failed, setFailed] = useState(""), [busy, setBusy] = useState(false);
  const act = (what: "publish" | "reject") => { setBusy(true); api(`/imports/${id}/${what}`, {}).then(close, (e: Error) => { setFailed(e.message); setBusy(false); }); };
  if (!p) return <section className="card">{error ? <p className="error">{error}</p> : "Comparing with the live list…"}</section>;
  const shrunk = p.live && p.import.rowCount < p.live.rowCount * 0.7;
  return <section className="card stack review">
    <h2>Review: {p.source.name}</h2>
    <p>{num(p.import.rowCount)} entries dated {p.import.sourceDate ? when(p.import.sourceDate) : "unknown"}. {num(p.added.count)} new or changed, {num(p.removed.count)} removed or replaced, {num(p.import.skipped)} skipped because of errors. {num(p.lotRestricted)} apply to certain lots only and will show as unverified.</p>
    {shrunk && <p className="error">This list is over 30% shorter than the live one. Check the source before publishing.</p>}
    {failed && <p className="error">{failed}</p>}
    {([["New or changed", p.added], ["Removed or replaced", p.removed]] as const).map(([label, d]) => d.count > 0 && <details key={label}><summary>{label}: {d.count > 50 ? `first 50 of ${num(d.count)}` : num(d.count)}</summary><div className="scroll"><table><thead><tr><th>Name</th><th>Brand</th><th>Size</th><th>Barcode</th><th>Status</th><th>Certifier</th></tr></thead><tbody>{d.sample.map((r, i) => <tr key={i}><td dir="auto">{r.name}{r.name_alt && ` / ${r.name_alt}`}</td><td dir="auto">{r.brand}</td><td dir="auto">{r.size}</td><td>{r.barcode.replace(/^0/, "")}</td><td>{r.status === "kosher" ? "Kosher" : "Not kosher"}{r.lot_restricted && ", certain lots"}</td><td dir="auto">{r.certifier}</td></tr>)}</tbody></table></div></details>)}
    <div className="buttons"><button className="primary" disabled={busy} onClick={() => act("publish")}>Publish</button><button disabled={busy} onClick={() => act("reject")}>Reject</button><button disabled={busy} onClick={close}>Decide later</button></div>
  </section>;
}

import { useEffect, useState, type FormEvent } from "react";
import { api, country, num, REASONS, title, useLoad, when, type Certifier, type Detail, type Product, type Verdict } from "./api";

const BADGE: Record<Verdict, [string, string]> = { kosher: ["✓", "Kosher"], not_kosher: ["✕", "Not kosher"], unverified: ["?", "Unverified"] };
export const Badge = ({ v }: { v: Verdict }) => <span className={`badge ${v}`}><b aria-hidden>{BADGE[v][0]}</b>{BADGE[v][1]}</span>;
const Thumb = ({ id, large }: { id: string | null; large?: boolean }) => id
  ? <img className={large ? "photo" : "thumb"} src={`/admin/api/images/${id}`} alt="" loading="lazy" /> : <span className="thumb empty">No photo</span>;

export function Products({ queue }: { queue?: boolean }) {
  const [text, setText] = useState(""), [q, setQ] = useState(""), [offset, setOffset] = useState(0);
  useEffect(() => { const t = setTimeout(() => { setQ(text.trim()); setOffset(0); }, 250); return () => clearTimeout(t); }, [text]);
  const { data, error } = useLoad<{ rows: Product[]; total: number }>(queue ? `/queue?offset=${offset}` : `/products?q=${encodeURIComponent(q)}&offset=${offset}`);
  return (
    <>
      <div className="head">
        <h1>{queue ? "Review queue" : "Products"} {data && <small className="muted">{num(data.total)}</small>}</h1>
        {!queue && <input type="search" placeholder="Name, brand or full barcode" aria-label="Search products" value={text} onChange={(e) => setText(e.target.value)} />}
      </div>
      {error && <p className="error">{error}</p>}
      {data?.rows.length === 0 && <p className="card muted">{queue ? "Nothing to review. Products appear here when shoppers scan something unverified." : "No products found."}</p>}
      <ul className="rows">
        {data?.rows.map((p) => (
          <li key={p.id}><a href={`#/product/${p.id}`}>
            <Thumb id={p.imageId} />
            <span className="grow"><strong dir="auto">{title(p)}</strong><span className="muted" dir="auto">{[p.nameAlt, p.size, p.findings?.summary].filter(Boolean).join(" · ") || "No details read yet"}</span></span>
            {p.flagged && <span className="tag">Flagged</span>}
            <span className="count"><strong>{num(p.scanCount)}</strong><span className="muted">scans</span></span>
          </a></li>
        ))}
      </ul>
      {data && data.total > 30 && (
        <div className="pager">
          <button disabled={!offset} onClick={() => setOffset(offset - 30)}>Previous</button>
          <span className="muted">{num(offset + 1)}–{num(Math.min(offset + 30, data.total))} of {num(data.total)}</span>
          <button disabled={offset + 30 >= data.total} onClick={() => setOffset(offset + 30)}>Next</button>
        </div>
      )}
    </>
  );
}

export function ProductPage({ id }: { id: string }) {
  const { data, error, reload } = useLoad<Detail>(`/products/${id}`);
  const certifiers = useLoad<Certifier[]>("/certifiers").data ?? [];
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  if (!data) return error ? <p className="error">{error}</p> : <p className="muted">Loading…</p>;
  const { product: p } = data;

  const run = (work: Promise<unknown>, done: string) => work.then(() => { setMessage({ ok: true, text: done }); reload(); }, (e: Error) => setMessage({ ok: false, text: e.message }));
  function decide(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const verdict = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement).value, f = new FormData(e.currentTarget);
    void run(api(`/products/${id}/decision`, { verdict, category: f.get("category"), certifierId: Number(f.get("certifier")) || null, note: f.get("note") }), "Decision saved. It applies from the next scan.");
  }
  function edit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void run(api(`/products/${id}`, Object.fromEntries(new FormData(e.currentTarget)), "PATCH"), "Details saved.");
  }

  return (
    <>
      <p><a href="#/queue">← Review queue</a></p>
      <h1 dir="auto">{title(p)}</h1>
      {message && <p className={message.ok ? "ok" : "error"} role="status">{message.text}</p>}
      <div className="columns">
        <div className="stack">
          <section className="card stack">
            <h2>Set status</h2>
            {data.verdicts.map(({ country: c, result: r }) => (
              <p key={c} className="line"><Badge v={r.verdict} /> <span>{country(c)}: {REASONS[r.reason] ?? r.reason}{r.source && `, ${r.source}`}{r.certifier && `, ${r.certifier}`}</span></p>
            ))}
            <form className="stack" onSubmit={decide}>
              <div className="pair">
                <label>Category<select name="category"><option value="">Not set</option><option value="pareve">Pareve</option><option value="dairy">Dairy</option><option value="meat">Meat</option><option value="fish">Fish</option><option value="passover">Kosher for Passover</option></select></label>
                <label>Certified by<select name="certifier"><option value="">Not set</option>{certifiers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
              </div>
              <label>Note shown to shoppers<textarea name="note" rows={2} maxLength={1000} dir="auto" /></label>
              <div className="buttons">
                <button className="kosher" value="kosher">✓ Kosher</button>
                <button className="not_kosher" value="not_kosher">✕ Not kosher</button>
                <button value="unverified">? Keep unverified</button>
              </div>
              <p className="muted small">Your decision overrides symbols and published lists in every country.</p>
            </form>
          </section>
          <section className="card stack">
            <h2>What was found</h2>
            {p.findings ? <>
              <p dir="auto">{p.findings.summary}</p>
              <dl>
                <dt>Symbols</dt><dd>{p.findings.symbols.length ? p.findings.symbols.map((s, i) => <div key={i} dir="auto">{s.description} ({s.legibility}{s.certifier ? `, ${s.certifier}` : ", no known agency"})</div>) : "None seen"}</dd>
                <dt>Ingredient concerns</dt><dd>{p.findings.concerns.length ? p.findings.concerns.map((c, i) => <div key={i} dir="auto">{c.ingredient} ({c.severity === "forbidden" ? "not kosher" : "depends on source"})</div>) : "None read"}</dd>
              </dl>
            </> : <p className="muted">No photo of this product has been read yet.</p>}
            {data.verdicts.some((v) => v.result.nearMatches.length > 0) && <><h3>Similar listings</h3><ul>{[...new Set(data.verdicts.flatMap((v) => v.result.nearMatches))].map((m) => <li key={m} dir="auto">{m}</li>)}</ul></>}
            {p.ingredients && <details><summary>Ingredients</summary><p dir="auto">{p.ingredients}</p></details>}
          </section>
          {data.reports.length > 0 && <section className="card"><h2>User reports</h2><ul>{data.reports.map((r) => <li key={r.id}><span dir="auto">{r.message}</span> <span className="muted">{when(r.createdAt)}{r.resolvedAt && ", resolved"}</span></li>)}</ul></section>}
        </div>
        <div className="stack">
          <section className="card">
            <h2>Photos</h2>
            {data.images.length ? <div className="photos">{data.images.map((i) => <a key={i} href={`/admin/api/images/${i}`} target="_blank" rel="noreferrer"><Thumb id={i} large /></a>)}</div> : <p className="muted">No photos yet.</p>}
          </section>
          <form className="card stack" onSubmit={edit} key={`${p.name}${p.brand}${p.size}${p.nameAlt}`}>
            <h2>Details</h2>
            <label>Name<input name="name" defaultValue={p.name ?? ""} dir="auto" /></label>
            <label>English name<input name="nameAlt" defaultValue={p.nameAlt ?? ""} /></label>
            <div className="pair"><label>Brand<input name="brand" defaultValue={p.brand ?? ""} dir="auto" /></label><label>Size<input name="size" defaultValue={p.size ?? ""} dir="auto" /></label></div>
            <p className="muted small">Barcodes: {data.barcodes.map((b) => b.replace(/^0/, "")).join(", ") || "none"}. Scanned {num(p.scanCount)} times{data.seenIn.length > 0 && `, in ${data.seenIn.map((s) => country(s.country)).join(", ")}`}.</p>
            <div><button>Save details</button></div>
          </form>
          <Merge product={p} />
          <section className="card">
            <h2>Decision history</h2>
            {data.decisions.length ? <ul className="history">{data.decisions.map((d) => <li key={d.id}><Badge v={d.verdict} /> <span className="muted">{when(d.createdAt)} by {d.admin ?? "deleted admin"}</span>{(d.certifier || d.category || d.note) && <div dir="auto">{[d.certifier, d.category, d.note].filter(Boolean).join(" · ")}</div>}</li>)}</ul> : <p className="muted">No decisions yet.</p>}
          </section>
        </div>
      </div>
    </>
  );
}

function Merge({ product }: { product: Product }) {
  const [q, setQ] = useState(""), [error, setError] = useState("");
  const { data } = useLoad<{ rows: Product[] }>(`/products?q=${encodeURIComponent(q.trim() || product.brand || product.name || "")}`);
  async function merge(into: Product) {
    if (!confirm(`Merge "${title(product)}" into "${title(into)}"? Its barcodes, photos and scans move over, and this entry is removed. This can't be undone.`)) return;
    try { await api(`/products/${product.id}/merge`, { into: into.id }); location.hash = `#/product/${into.id}`; } catch (e) { setError((e as Error).message); }
  }
  return (
    <details className="card">
      <summary><h2>Merge a duplicate</h2></summary>
      <div className="stack">
        <input type="search" aria-label="Find the product to keep" placeholder="Find the product to keep" value={q} onChange={(e) => setQ(e.target.value)} />
        {error && <p className="error">{error}</p>}
        {data?.rows.filter((r) => r.id !== product.id).slice(0, 5).map((r) => <div key={r.id} className="line"><span className="grow" dir="auto">{title(r)} {r.size}</span><button type="button" onClick={() => merge(r)}>Merge into this</button></div>)}
      </div>
    </details>
  );
}

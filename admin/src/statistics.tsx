import { useState } from "react";
import { country, num, title, useLoad, type Stats, type Verdict } from "./api";

const MODES = [["barcode", "Barcode", "var(--series-1)"], ["photo", "Photo", "var(--series-2)"], ["live", "Live shelf", "var(--series-3)"]] as const;
const VERDICTS: [Verdict, string, string, string][] = [["kosher", "✓", "Kosher", "var(--good)"], ["unverified", "?", "Unverified", "var(--warning)"], ["not_kosher", "✕", "Not kosher", "var(--critical)"]];
const usd = (n: number) => `$${n.toFixed(n < 1 ? 3 : 2)}`;
const shortDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export function Statistics() {
  const [days, setDays] = useState(30);
  const { data: s, error } = useLoad<Stats>(`/stats?days=${days}`);
  const items = s?.byVerdict.reduce((n, v) => n + v.items, 0) ?? 0;
  const of = (v: Verdict) => s?.byVerdict.filter((x) => x.verdict === v).reduce((n, x) => n + x.items, 0) ?? 0;
  const maxCountry = Math.max(1, ...(s?.byCountry.map((c) => c.scans) ?? []));
  return (
    <>
      <div className="head"><h1>Statistics</h1>
        <div className="segments" role="group" aria-label="Period">{[7, 30, 90].map((d) => <button key={d} aria-pressed={days === d} onClick={() => setDays(d)}>{d} days</button>)}</div>
      </div>
      {error && <p className="error">{error}</p>}
      {s && <>
        <div className="tiles">
          <Tile label="Scans" value={num(s.scans)} /><Tile label="Devices" value={num(s.devices)} />
          <Tile label="Resolved automatically or by you" value={items ? `${Math.round((1 - of("unverified") / items) * 100)}%` : "–"} />
          <Tile label="Waiting for review" value={num(s.queue)} /><Tile label="AI cost" value={usd(s.ai.reduce((n, a) => n + a.cost, 0))} />
        </div>
        <section className="card"><h2>Scans per day</h2><Daily s={s} /></section>
        <div className="columns even">
          <section className="card stack"><h2>Results</h2>
            {items ? <>
              <div className="split">{VERDICTS.map(([v, , label, color]) => of(v) > 0 && <span key={v} title={`${label}: ${num(of(v))}`} style={{ flexGrow: of(v), background: color }} />)}</div>
              <table><tbody>{VERDICTS.map(([v, icon, label, color]) => <tr key={v}><td><i className="dot" style={{ background: color }} />{icon} {label}</td><td className="n">{num(of(v))}</td><td className="n">{Math.round(of(v) / items * 100)}%</td></tr>)}</tbody></table>
            </> : <p className="muted">No results in this period.</p>}
          </section>
          <section className="card"><h2>Scans by country</h2>
            {s.byCountry.length ? <table><tbody>{s.byCountry.slice(0, 8).map((c) => <tr key={c.country}><td>{country(c.country)}</td><td className="barcell"><span className="hbar" style={{ width: `${c.scans / maxCountry * 100}%` }} /></td><td className="n">{num(c.scans)}</td></tr>)}</tbody></table> : <p className="muted">No scans in this period.</p>}
          </section>
          <section className="card"><h2>Most scanned, still unverified</h2>
            {s.topUnverified.length ? <table><tbody>{s.topUnverified.map((p) => <tr key={p.id}><td><a href={`#/product/${p.id}`} dir="auto">{title(p)}</a></td><td className="n">{num(p.scanCount)}</td></tr>)}</tbody></table> : <p className="muted">Nothing is waiting.</p>}
          </section>
          <section className="card"><h2>AI use</h2>
            {s.ai.length ? <table><thead><tr><th>Purpose</th><th className="n">Calls</th><th className="n">Average time</th><th className="n">Cost</th></tr></thead><tbody>{s.ai.map((a) => <tr key={a.purpose + a.model}><td>{{ photo: "Product photos", live: "Live frames", confirm: "Symbol checks" }[a.purpose] ?? a.purpose}</td><td className="n">{num(a.calls)}</td><td className="n">{(a.avg_ms / 1000).toFixed(1)} s</td><td className="n">{usd(a.cost)}</td></tr>)}</tbody></table> : <p className="muted">No AI calls in this period.</p>}
          </section>
        </div>
      </>}
    </>
  );
}

const Tile = ({ label, value }: { label: string; value: string }) => <div className="card tile"><span className="muted">{label}</span><strong>{value}</strong></div>;

function Daily({ s }: { s: Stats }) {
  const [hover, setHover] = useState<number | null>(null);
  const days = Array.from({ length: s.days }, (_, i) => { const d = new Date(`${s.since}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + i); return d.toISOString().slice(0, 10); });
  const rows = days.map((day) => ({ day, parts: MODES.map(([m]) => s.byDay.find((x) => x.day === day && x.mode === m)?.scans ?? 0) }));
  const total = (r: (typeof rows)[number]) => r.parts.reduce((a, b) => a + b, 0);
  const peak = Math.max(4, ...rows.map(total)), mag = 10 ** Math.floor(Math.log10(peak));
  const top = [1, 2, 4, 5, 10].map((m) => m * mag).find((v) => v >= peak)!;
  const W = 900, H = 220, left = 44, base = H - 24, step = (W - left) / days.length, bar = Math.min(24, step - 2), y = (v: number) => base - (v / top) * (base - 10);
  const h = hover === null ? null : rows[hover]!;
  return (
    <>
      <div className="legend">{MODES.map(([m, label, color]) => <span key={m}><i className="dot" style={{ background: color }} />{label}</span>)}</div>
      <div className="plot" onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Scans per day by mode. The table below has the same numbers.">
          {[0, top / 2, top].map((v) => <g key={v}><line x1={left} x2={W} y1={y(v)} y2={y(v)} stroke="var(--grid)" /><text x={left - 8} y={y(v) + 4} textAnchor="end">{num(v)}</text></g>)}
          {rows.map((r, i) => {
            const x = left + i * step + (step - bar) / 2, last = r.parts.findLastIndex((v) => v > 0);
            let sum = 0;
            return <g key={r.day} onMouseEnter={() => setHover(i)}>
              <rect x={left + i * step} y={0} width={step} height={base} fill={hover === i ? "var(--hover)" : "transparent"} />
              {r.parts.map((v, k) => {
                if (!v) return null;
                const bottom = y(sum), height = Math.max(1, bottom - y(sum += v) - (k === last ? 0 : 2)), t = bottom - height, c = k === last ? Math.min(4, height, bar / 2) : 0;
                return <path key={k} fill={MODES[k]![2]} d={`M${x} ${bottom}V${t + c}q0-${c} ${c}-${c}H${x + bar - c}q${c} 0 ${c} ${c}V${bottom}z`} />;
              })}
              {i % Math.ceil(days.length / 8) === 0 && <text x={left + i * step + step / 2} y={H - 6} textAnchor="middle">{shortDay(r.day)}</text>}
            </g>;
          })}
        </svg>
        {h && <div className="tip" style={{ left: `${Math.min(80, (left + hover! * step) / W * 100)}%` }}><strong>{shortDay(h.day)}</strong>{MODES.map(([m, label, color], k) => <span key={m}><i className="dot" style={{ background: color }} />{label}<b>{num(h.parts[k]!)}</b></span>)}</div>}
      </div>
      <details><summary>Show as table</summary><table><thead><tr><th>Day</th>{MODES.map(([m, l]) => <th key={m} className="n">{l}</th>)}</tr></thead><tbody>{rows.filter(total).map((r) => <tr key={r.day}><td>{shortDay(r.day)}</td>{r.parts.map((v, k) => <td key={k} className="n">{num(v)}</td>)}</tr>)}</tbody></table></details>
    </>
  );
}

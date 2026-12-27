import { useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { api, ApiError } from "./api";
import { Agencies, Lists, Reports } from "./manage";
import { ProductPage, Products } from "./products";
import { Statistics } from "./statistics";
import "./style.css";

const PAGES = [["queue", "Review queue"], ["statistics", "Statistics"], ["products", "Products"], ["reports", "User reports"], ["agencies", "Agencies"], ["lists", "Published lists"]] as const;

function useHash() {
  const read = () => location.hash.slice(2) || "queue";
  const [hash, set] = useState(read);
  useEffect(() => { const f = () => { set(read()); scrollTo(0, 0); }; addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  return hash;
}

function Login({ onDone }: { onDone: (email: string) => void }) {
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError("");
    const f = new FormData(e.currentTarget);
    try { onDone((await api<{ email: string }>("/login", { email: f.get("email"), password: f.get("password") })).email); }
    catch (err) { setError((err as Error).message); setBusy(false); }
  }
  return (
    <main className="login">
      <form className="card stack" onSubmit={submit}>
        <h1>KosherLens Admin</h1>
        <label>Email<input name="email" type="email" autoComplete="username" required autoFocus /></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </main>
  );
}

function App() {
  const [user, setUser] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState("");
  const hash = useHash();
  useEffect(() => {
    api<{ email: string }>("/me").then((m) => setUser(m.email), (e: ApiError) => e.status === 401 ? setUser(null) : setError(e.message));
    const out = () => setUser(null);
    addEventListener("signed-out", out); return () => removeEventListener("signed-out", out);
  }, []);
  if (error) return <main className="login"><p className="error">{error}</p></main>;
  if (user === undefined) return null;
  if (user === null) return <Login onDone={setUser} />;
  const [page, id] = hash.split("/");
  return (
    <>
      <header className="top">
        <strong>KosherLens</strong>
        <nav>{PAGES.map(([key, label]) => <a key={key} href={`#/${key}`} aria-current={page === key ? "page" : undefined}>{label}</a>)}</nav>
        <span className="muted user">{user}</span>
        <button onClick={() => api("/logout", {}).then(() => setUser(null), (e: Error) => alert(e.message))}>Sign out</button>
      </header>
      <main>
        {page === "queue" && <Products key="queue" queue />}
        {page === "products" && <Products key="products" />}
        {page === "product" && id && <ProductPage key={id} id={id} />}
        {page === "statistics" && <Statistics />}
        {page === "reports" && <Reports />}
        {page === "agencies" && <Agencies />}
        {page === "lists" && <Lists />}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);

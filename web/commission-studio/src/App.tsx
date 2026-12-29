import { useEffect, useMemo, useRef, useState } from "react";
import { Aftercare, Tracking } from "./Care";
import { Designer } from "./Designer";
import { ApiClient, isRecord, messageOf, normalizeGateway } from "./http";
import type { Design } from "./model";
import { defaultConnection, loadRecords, saveConnection, storeRecords, type Connection, type SavedRecord } from "./storage";
import { Input } from "./shared";

type View = "design" | "aftercare" | "tracking";
const views: [View, string][] = [["design", "Bespoke Commission"], ["aftercare", "Lifetime Aftercare"], ["tracking", "Tracking & Drafts"]];

function currentView(): View {
  const hash = window.location.hash.slice(1);
  return hash === "aftercare" || hash === "tracking" ? hash : "design";
}

export default function App() {
  const [view, setView] = useState<View>(currentView);
  const [connection, setConnection] = useState<Connection>(defaultConnection);
  const [gatewayInput, setGatewayInput] = useState(connection.gateway);
  const [connectionError, setConnectionError] = useState("");
  const [records, setRecords] = useState<SavedRecord[]>(loadRecords);
  const recordsRef = useRef(records);
  const [storageError, setStorageError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [restored, setRestored] = useState<{ design: Design; key: string } | null>(null);
  const [status, setStatus] = useState("");
  const [checking, setChecking] = useState(false);
  const generation = useRef(0);

  const api = useMemo(() => new ApiClient({ baseUrl: connection.gateway, offline: connection.offline }), [connection]);

  useEffect(() => {
    const handler = () => setView(currentView());
    window.addEventListener("hashchange", handler);
    return () => window.removeEventListener("hashchange", handler);
  }, []);

  function navigate(next: View) {
    if (busy && next !== view) return;
    window.location.hash = next;
    setView(next);
  }

  function write(next: SavedRecord[]) {
    recordsRef.current = next;
    setRecords(next);
    setStorageError(!storeRecords(next));
  }
  function save(record: SavedRecord) {
    write([record, ...recordsRef.current.filter(r => r.id !== record.id)].slice(0, 50));
  }

  function connect(next: Connection) {
    if (busy) return;
    generation.current++;
    setChecking(false);
    setConnection(next);
    saveConnection(next);
    setGatewayInput(next.gateway);
    setStatus("");
    setConnectionError("");
  }

  async function checkConnection() {
    const id = ++generation.current;
    setChecking(true);
    const names = [
      ["/health/valuation", "Valuation"], ["/health/gemology", "Gemology"],
      ["/health/ring", "Ring atelier"], ["/health/aftercare", "Aftercare"],
    ];
    const results = await Promise.all(names.map(async ([path, name]) => {
      try {
        const health = await api.request<{ status: string }>(path, v => isRecord(v) && typeof v.status === "string");
        return name + ": " + (health.status === "ok" ? "connected" : "degraded");
      } catch {
        return name + ": unavailable";
      }
    }));
    if (id === generation.current) {
      setStatus(results.join(" · "));
      setChecking(false);
    }
  }

  const dockerHome = "../";

  return <>
    <header className="site-header">
      <a className="brand" href={dockerHome}><span aria-hidden="true">✧</span> Silver Cloud</a>
      <a className="back" href={dockerHome}>← Return to the collection</a>
    </header>
    <main>
      <section className="hero">
        <p className="eyebrow">Forged in moonlight. Crafted to order.</p>
        <h1>The Bespoke Commission Studio</h1>
        <p>Design an heirloom with our atelier, arrange its lifelong care, and follow every step of its journey.</p>
      </section>

      <div className="toolbar">
        <nav aria-label="Studio sections">
          {views.map(([key, title]) => <a key={key} href={"#" + key} aria-current={view === key ? "page" : undefined}
            className={view === key ? "active" : ""} aria-disabled={busy && view !== key}
            onClick={e => { e.preventDefault(); navigate(key); }}>
            {title}{key === "tracking" && records.length ? " (" + records.length + ")" : ""}
          </a>)}
        </nav>
        <details className="connection">
          <summary>{connection.offline ? "Offline studio" : "Atelier connection"}</summary>
          <div className="connection-panel">
            <p className="small muted">{connection.offline
              ? "You can design a piece and save drafts on this device. Connect an atelier gateway to register commissions and check live status."
              : "Requests are sent through the atelier gateway."}</p>
            <form onSubmit={e => {
              e.preventDefault();
              try { connect({ gateway: normalizeGateway(gatewayInput), offline: false }); }
              catch (err) { setConnectionError(messageOf(err)); }
            }}>
              <Input name="Atelier gateway" value={gatewayInput} onChange={setGatewayInput}
                placeholder="https://atelier.example.com/studio-api" />
              {connectionError && <p className="error small" role="alert">{connectionError}</p>}
              <button className="primary full" disabled={busy}>Connect gateway</button>
            </form>
            {!connection.offline && <button className="secondary full" disabled={checking || busy} onClick={() => void checkConnection()}>
              {checking ? "Checking services…" : "Check services"}
            </button>}
            {!connection.offline && <button className="secondary full" disabled={busy}
              onClick={() => connect({ ...connection, offline: true })}>Work offline</button>}
            {status && <p className="small" role="status">{status}</p>}
          </div>
        </details>
      </div>

      {connection.offline && <p className="banner" role="status">Offline studio — browse design estimates and save drafts here. Live registration and tracking are unavailable.</p>}
      {storageError && <p className="banner error" role="alert">Your browser could not save local records. Download your proposal or note your references before leaving this page.</p>}

      <div key={connection.gateway + ":" + connection.offline}>
        <div hidden={view !== "design"}>
          <Designer key={restored?.key ?? "initial"} api={api} initial={restored?.design} save={save} onBusy={setBusy} />
        </div>
        <div hidden={view !== "aftercare"}><Aftercare api={api} save={save} onBusy={setBusy} /></div>
        <div hidden={view !== "tracking"}>
          <Tracking api={api} records={records}
            remove={id => write(recordsRef.current.filter(r => r.id !== id))}
            restore={r => {
              if (r.design) {
                setRestored({ design: r.design, key: r.id + ":" + Date.now() });
                navigate("design");
              }
            }} />
        </div>
      </div>
    </main>
    <footer className="site-footer">Silver Cloud · Mayfair · Paris · New York
      <p>Valuations and insurance figures are estimates. No payment is collected in this studio.</p>
    </footer>
  </>;
}

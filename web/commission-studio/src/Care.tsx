import { useRef, useState } from "react";
import { ApiClient, ServiceError, isRecord, messageOf } from "./http";
import { dateLabel, label, type RepairEstimate, type Ticket } from "./model";
import {
  estimateRepair, openTicket, validateRepair, type RepairForm, type RepairLine,
} from "./studio";
import {
  isProductionReference, isRepairReference, newId, type SavedRecord, type Tracked,
} from "./storage";
import { validBookedProduction, validTicket } from "./studio";
import { Input, ProductionView, RepairView, Select, metalName, type SaveHandler } from "./shared";
import type { Production } from "./model";

const operations: [string, string][] = [
  ["inspection_clean", "Ultrasonic inspection & hand clean"],
  ["polish_refinish", "Polish & refinish"],
  ["rhodium_replate", "Rhodium re-plating"],
  ["prong_retip", "Prong retipping (per prong)"],
  ["resize", "Ring resizing"],
  ["clasp_repair", "Clasp repair or replacement"],
  ["chain_repair", "Chain link repair"],
  ["stone_reset", "Stone reset & setting check"],
];

const initialRepair = (): RepairForm => ({
  certificateSerial: "", verificationSeal: "", issueType: "wear_and_tear",
  priority: "standard", thirdPartyRepair: false,
  lines: [{ operation: "polish_refinish", quantity: 1 }],
});

export function TicketView({ ticket }: { ticket: Ticket }) {
  return <div>
    <div className="card-heading"><p className="reference">{ticket.reference}</p><span className="badge live">{label(ticket.status)}</span></div>
    <p>{ticket.description}</p>
    <dl className="facts">
      <div><dt>Certificate</dt><dd>{ticket.certificateSerial}</dd></div>
      <div><dt>Service target</dt><dd>{dateLabel(ticket.sla.dueOn)}</dd></div>
      <div><dt>Service status</dt><dd>{label(ticket.sla.state)}</dd></div>
    </dl>
    <ol className="timeline">{ticket.history.map(h => <li key={h.sequence}>
      <strong>{label(h.toStatus)}</strong><span>{dateLabel(h.occurredAt)}</span>{h.note && <span>{h.note}</span>}
    </li>)}</ol>
    <RepairView estimate={ticket.estimate} />
  </div>;
}

export function Aftercare({ api, save, onBusy }: {
  api: ApiClient; save: SaveHandler; onBusy: (busy: boolean) => void;
}) {
  const [form, setForm] = useState<RepairForm>(initialRepair);
  const [description, setDescription] = useState("");
  const [estimate, setEstimate] = useState<RepairEstimate | null>(null);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [error, setError] = useState("");
  const [offline, setOffline] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  function change(next: RepairForm) {
    setForm(next); setEstimate(null); setTicket(null); setError(""); setOffline(false); setNotice("");
  }
  function line(index: number, patch: Partial<RepairLine>) {
    change({ ...form, lines: form.lines.map((l, i) => i === index ? { ...l, ...patch } : l) });
  }

  function saveDraft() {
    save({
      id: newId(), kind: "draft", savedAt: new Date().toISOString(),
      title: "Repair draft — " + label(form.issueType), gateway: api.baseUrl,
      repairNote: [form.certificateSerial.trim(), ...form.lines.map(l =>
        (operations.find(o => o[0] === l.operation)?.[1] ?? l.operation) + " × " + l.quantity),
        description.trim()].filter(Boolean).join(" · "),
    });
    setNotice("Repair draft saved on this device. No repair ticket has been opened. Your verification seal was not stored.");
  }

  async function run(action: "estimate" | "open") {
    if (lock.current) return;
    const invalid = validateRepair(form);
    if (invalid) { setError(invalid); return; }
    if (action === "open") {
      if (!estimate) return;
      if (!description.trim() || description.trim().length > 500) {
        setError("Describe the repair in 1 to 500 characters."); return;
      }
    }
    lock.current = true; setBusy(true); onBusy(true); setError(""); setNotice("");
    try {
      if (action === "estimate") {
        setEstimate(null); setOffline(false);
        setEstimate(await estimateRepair(api, form));
      } else {
        const created = await openTicket(api, form, description);
        setTicket(created); setEstimate(null);
        save({
          id: "repair:" + api.baseUrl + ":" + created.reference, kind: "commission",
          savedAt: new Date().toISOString(), title: "Repair — " + label(created.issueType),
          gateway: api.baseUrl, repairReference: created.reference,
        });
        setNotice("Your repair request has been received. Keep reference " + created.reference + " to track its progress.");
      }
    } catch (e) {
      if (e instanceof ServiceError && e.kind !== "rejected") {
        setOffline(true);
        setEstimate(null);
        setError(e.message + (action === "open"
          ? " We could not confirm whether the ticket was opened. Contact the atelier before submitting the same repair again."
          : " Warranty and repair pricing cannot be verified while offline."));
      } else {
        setError(messageOf(e));
        if (action === "open") setEstimate(null);
      }
    } finally {
      lock.current = false; setBusy(false); onBusy(false);
    }
  }

  return <div className="layout equal">
    <fieldset className="card form-card" disabled={busy}>
      <legend className="sr-only">Aftercare request</legend>
      <p className="eyebrow">Lifetime atelier care</p>
      <h2>Care for your jewel</h2>
      <p className="muted">Enter the serial and verification seal from your provenance certificate. The seal is used only for this request and is never saved in your browser.</p>
      <Input name="Certificate serial" value={form.certificateSerial} placeholder="SC-2026-0001"
        onChange={v => change({ ...form, certificateSerial: v })} autoComplete="off" />
      <Input name="Verification seal" type="password" value={form.verificationSeal} maxLength={64}
        onChange={v => change({ ...form, verificationSeal: v })} autoComplete="off" />
      <button type="button" className="text-button" onClick={() => change({
        ...initialRepair(), certificateSerial: "SC-2026-0001",
        verificationSeal: "5c7d9d8d2d70ebb389f555699ca5776dd00934b289090213d7becfd5ab0c27d4",
        issueType: "resizing", lines: [{ operation: "resize", quantity: 1, sizeChange: -1 }],
      })}>Use demonstration certificate</button>

      <div className="grid spaced">
        <Select name="Reason for care" value={form.issueType}
          options={["manufacturing_defect", "wear_and_tear", "accidental_damage", "resizing", "lost_stone", "clasp_failure"].map(x => [x, label(x)] as const)}
          onChange={v => change({ ...form, issueType: v })} />
        <Select name="Repair priority" value={form.priority}
          options={[["standard", "Standard"], ["priority_vault", "Priority vault"], ["bridal_rush", "Bridal rush"]]}
          onChange={v => change({ ...form, priority: v })} />
      </div>

      {form.lines.map((l, i) => <div className="repair-line" key={i}>
        <div className="grid">
          <Select name={"Repair operation " + (i + 1)} value={l.operation} options={operations}
            onChange={v => {
              const lines = [...form.lines];
              lines[i] = v === "resize" ? { operation: v, quantity: 1, sizeChange: 1 } : { operation: v, quantity: 1 };
              change({ ...form, lines });
            }} />
          {l.operation === "resize"
            ? <Input name={"Size change " + (i + 1)} type="number" min={-4} max={4} step={0.25}
                value={Number.isNaN(l.sizeChange) ? "" : l.sizeChange ?? ""} onChange={v => line(i, { sizeChange: v === "" ? NaN : Number(v) })} />
            : <Input name={"Quantity " + (i + 1)} type="number" min={1} max={20} step={1}
                value={Number.isNaN(l.quantity) ? "" : l.quantity} onChange={v => line(i, { quantity: v === "" ? NaN : Number(v) })} />}
        </div>
        {form.lines.length > 1 && <button className="text-button" type="button"
          onClick={() => change({ ...form, lines: form.lines.filter((_, j) => j !== i) })}>Remove operation {i + 1}</button>}
      </div>)}
      <button className="secondary" type="button" disabled={form.lines.length >= 12}
        onClick={() => change({ ...form, lines: [...form.lines, { operation: "inspection_clean", quantity: 1 }] })}>Add repair operation</button>
      <label className="check spaced"><input type="checkbox" checked={form.thirdPartyRepair}
        onChange={e => change({ ...form, thirdPartyRepair: e.target.checked })} />This piece has previously been repaired by another jeweler</label>
      <button className="primary full" type="button" onClick={() => void run("estimate")}>{busy ? "Contacting the atelier…" : "Get repair estimate"}</button>
    </fieldset>

    <div className="stack" aria-live="polite">
      {error && <div className="card error" role="alert">{error}</div>}
      {notice && <div className="card confirmation" role="status">{notice}</div>}
      {offline && <section className="card">
        <h2>While you are offline</h2>
        <p>Store the piece separately in a soft pouch. Avoid polishing paste, ultrasonic cleaners, and steam until the atelier has inspected it.</p>
        <button className="secondary" type="button" onClick={saveDraft}>Save repair draft</button>
      </section>}
      {estimate && <section className="card">
        <h2>Repair estimate</h2>
        {estimate.coverage === "ineligible" && <p className="error" role="alert">This certificate could not be authenticated. Check the serial and verification seal before continuing.</p>}
        <RepairView estimate={estimate} />
        <div className="field spaced">
          <label htmlFor="repair-description">Describe the issue</label>
          <textarea id="repair-description" rows={4} maxLength={500} value={description} disabled={busy}
            onChange={e => setDescription(e.target.value)} />
        </div>
        <button className="primary full" type="button" disabled={busy || estimate.coverage === "ineligible"}
          onClick={() => void run("open")}>{busy ? "Opening repair ticket…" : "Open repair ticket"}</button>
      </section>}
      {ticket && <section className="card"><h2>Repair ticket</h2><TicketView ticket={ticket} /></section>}
      {!estimate && !ticket && !offline && <section className="card empty">
        <p className="eyebrow">Made to be cherished</p>
        <h2>Clear care, every time</h2>
        <p className="muted">Review warranty coverage and the full cost of each repair before opening a ticket. You can then follow the repair through inspection, workshop care, quality control, and collection.</p>
      </section>}
    </div>
  </div>;
}

export async function track(api: ApiClient, raw: string): Promise<Tracked> {
  const ref = raw.trim().toUpperCase();
  if (isProductionReference(ref)) {
    return { kind: "production", data: await api.request<Production>("/api/v1/production/commissions/" + encodeURIComponent(ref), validBookedProduction) };
  }
  if (isRepairReference(ref)) {
    return { kind: "repair", data: await api.request<Ticket>("/api/v1/aftercare/tickets/" + encodeURIComponent(ref), validTicket) };
  }
  throw new ServiceError("Enter a workshop reference (SC-MTO-2026-0001) or repair reference (SC-AC-2026-0001).", "rejected");
}

export function Tracking({ api, records, remove, restore }: {
  api: ApiClient; records: SavedRecord[]; remove: (id: string) => void; restore: (r: SavedRecord) => void;
}) {
  const [reference, setReference] = useState("");
  const [result, setResult] = useState<Tracked | null>(null);
  const [local, setLocal] = useState<SavedRecord | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);

  async function lookup(value = reference, saved?: SavedRecord) {
    const id = ++sequence.current;
    setReference(value); setError(""); setResult(null); setLocal(saved ?? null);
    const ref = value.trim().toUpperCase();
    if (!saved && !isProductionReference(ref) && !isRepairReference(ref)) {
      const match = records.find(r => r.commission?.reference === ref);
      if (match) {
        setLocal(match);
        if (match.productionReference) { await lookup(match.productionReference, match); return; }
        setBusy(false);
        return;
      }
    }
    if (saved && saved.gateway !== api.baseUrl) {
      setBusy(false);
      setError("This record was saved with a different atelier connection. Restore that connection to refresh its status.");
      return;
    }
    setBusy(true);
    try {
      const found = await track(api, ref);
      if (id === sequence.current) setResult(found);
    } catch (e) {
      if (id === sequence.current) setError(messageOf(e));
    } finally {
      if (id === sequence.current) setBusy(false);
    }
  }

  function openSaved(r: SavedRecord) {
    const ref = r.repairReference ?? r.productionReference;
    if (ref) { setReference(ref); void lookup(ref, r); }
    else {
      ++sequence.current; setBusy(false); setReference(r.commission?.reference ?? "");
      setResult(null); setError(""); setLocal(r);
    }
  }

  return <div className="layout equal">
    <section className="card">
      <p className="eyebrow">Your silver thread</p>
      <h2>Saved on this device</h2>
      {records.length === 0 && <p className="muted">Commissions, repair tickets, and drafts you save will appear here.</p>}
      <ul className="saved-list">{records.map(r => <li key={r.id}>
        <div>
          <strong>{r.title}</strong>
          <p className="small muted">{r.commission?.reference ?? r.repairReference ?? "Draft"} · {dateLabel(r.savedAt)}</p>
        </div>
        <div className="actions">
          {r.kind === "draft"
            ? (r.design && isRecord(r.design) ? <button className="secondary" onClick={() => restore(r)}>Continue design</button>
              : <button className="secondary" onClick={() => openSaved(r)}>View draft</button>)
            : <button className="secondary" onClick={() => openSaved(r)}>View details</button>}
          <button className="text-button" onClick={() => { remove(r.id); if (local?.id === r.id) setLocal(null); }}
            aria-label={"Remove " + (r.commission?.reference ?? r.repairReference ?? r.title) + " from this device"}>Remove</button>
        </div>
      </li>)}</ul>
      {records.length > 0 && <p className="small muted">Removing a record only removes its local copy. It does not cancel a commission or repair.</p>}
    </section>
    <div className="stack">
      <form className="card" onSubmit={e => { e.preventDefault(); void lookup(); }}>
        <h2>Track a reference</h2>
        <Input name="Tracking reference" value={reference} onChange={setReference} placeholder="SC-MTO-2026-0001 or SC-AC-2026-0001" />
        <button className="primary full" disabled={busy}>{busy ? "Checking status…" : "Track status"}</button>
      </form>
      <div aria-live="polite" className="stack">
        {error && <div className="card error" role="alert">{error}</div>}
        {local && <section className="card">
          <p className="eyebrow">Saved copy · {dateLabel(local.savedAt)}</p>
          <h2>{local.title}</h2>
          {local.commission && <dl className="facts">
            <div><dt>Commission</dt><dd>{local.commission.reference}</dd></div>
            <div><dt>Metal</dt><dd>{metalName(local.commission.metal)}</dd></div>
            <div><dt>Stone</dt><dd>{label(local.commission.gemstone)} · {local.commission.carat_weight} ct</dd></div>
            <div><dt>Valuation</dt><dd>{new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(local.commission.total_usd)}</dd></div>
          </dl>}
          {local.productionReference && <p>Workshop reference: {local.productionReference}</p>}
          {local.repairNote && <p>{local.repairNote}</p>}
        </section>}
        {result && <section className="card">
          <h2>{result.kind === "production" ? "Workshop reservation" : "Repair progress"}</h2>
          {result.kind === "production" ? <ProductionView plan={result.data} /> : <TicketView ticket={result.data} />}
        </section>}
      </div>
    </div>
  </div>;
}

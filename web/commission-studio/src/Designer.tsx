import { useEffect, useRef, useState } from "react";
import { ApiClient, ServiceError, isAbort, messageOf } from "./http";
import {
  canonicalSize, clarities, defaultDesign, deliveries, fonts, gems, label, metals, money,
  pieces, sizeChoices, sizeLabel, territories, today, validateDesign,
  type Clarity, type Delivery, type Design, type Font, type Gem, type Metal, type Piece, type SizeSystem,
} from "./model";
import { bookProduction, canSubmit, createCommission, prepareProposal, proposalComplete, type Proposal } from "./studio";
import { commissionRecord, newId, type SavedRecord } from "./storage";
import { Input, Panel, ProductionView, Select, downloadJson, options, type SaveHandler } from "./shared";

export function restoreDesign(saved?: Design): Design {
  if (!saved) return { ...defaultDesign };
  const d = { ...defaultDesign, ...saved };
  if (!(d.piece in pieces) || !(d.metal in metals) || !(d.gem in gems) || !(d.font in fonts) ||
      !(d.clarity in clarities) || !(d.delivery in deliveries) || !(d.territory in territories) ||
      !["US", "UK", "EU", "JP"].includes(d.sizeSystem) || typeof d.engraving !== "string") {
    return { ...defaultDesign };
  }
  return d;
}

export function Designer({ api, initial, save, onBusy }: {
  api: ApiClient; initial?: Design; save: SaveHandler; onBusy: (busy: boolean) => void;
}) {
  const [design, setDesign] = useState<Design>(() => restoreDesign(initial));
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [busy, setBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [reserve, setReserve] = useState(true);
  const [confirmation, setConfirmation] = useState<{ title: string; lines: string[]; warning?: boolean } | null>(null);
  const controller = useRef<AbortController | null>(null);
  const submitLock = useRef(false);

  useEffect(() => () => controller.current?.abort(), []);

  // A changed connection invalidates the displayed proposal.
  useEffect(() => {
    controller.current?.abort();
    setProposal(null);
    setBusy(false);
  }, [api]);

  function update<K extends keyof Design>(key: K, value: Design[K]) {
    controller.current?.abort();
    setBusy(false);
    setProposal(null);
    setConfirmation(null);
    setErrors([]);
    setDesign(d => ({ ...d, [key]: value }));
  }

  function changeSystem(system: SizeSystem) {
    const row = canonicalSize(design.sizeUs, system);
    update("sizeSystem", system);
    setDesign(d => ({ ...d, sizeSystem: system, sizeUs: row.us }));
  }

  async function calculate() {
    const invalid = validateDesign(design);
    setErrors(invalid);
    if (invalid.length) return;
    controller.current?.abort();
    const c = new AbortController();
    controller.current = c;
    setBusy(true);
    setProposal(null);
    setConfirmation(null);
    try {
      const result = await prepareProposal(api, design, c.signal);
      if (!c.signal.aborted) setProposal(result);
    } catch (e) {
      if (!isAbort(e) && !c.signal.aborted) setErrors([messageOf(e)]);
    } finally {
      if (controller.current === c) setBusy(false);
    }
  }

  function saveDraft(reason?: string) {
    if (!proposal) return;
    const record: SavedRecord = {
      id: newId(), kind: "draft", savedAt: new Date().toISOString(),
      title: "Draft " + gems[proposal.design.gem].name.toLowerCase() + " " + proposal.design.piece,
      gateway: api.baseUrl, design: proposal.design,
      price: proposal.valuation.state === "error" ? undefined : proposal.valuation.data.total_usd,
    };
    save(record);
    setConfirmation({
      title: "Design draft saved on this device",
      lines: [reason ?? "No commission has been submitted and no workshop capacity has been reserved."],
      warning: true,
    });
  }

  async function submit() {
    if (!proposal || submitLock.current || !canSubmit(proposal)) return;
    if (name.trim().length < 2) { setErrors(["Enter your full name (at least 2 characters)."]); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setErrors(["Enter a valid email address."]); return; }
    if (!proposalComplete(proposal)) { saveDraft(); return; }
    setErrors([]);
    submitLock.current = true;
    setSubmitting(true);
    onBusy(true);
    try {
      const c = await createCommission(api, proposal, name, email);
      const record = commissionRecord(c, api.baseUrl, proposal.design);
      save(record);
      const lines = ["Commission reference: " + c.reference, "Confirmed valuation: " + money(c.total_usd) + ". No payment has been taken."];
      let warning = false;
      if (reserve) {
        try {
          const booked = await bookProduction(api, proposal, c.reference);
          if (booked.reference) {
            save({ ...record, productionReference: booked.reference });
            lines.push("Workshop reservation: " + booked.reference);
          }
        } catch (e) {
          warning = true;
          lines.push("Your commission is registered, but the workshop reservation could not be confirmed. " +
            messageOf(e) + " Please contact the atelier with your commission reference before requesting another reservation.");
        }
      }
      setConfirmation({ title: "Your commission has been received", lines, warning });
      setProposal(null);
      setName(""); setEmail("");
    } catch (e) {
      if (e instanceof ServiceError && e.kind !== "rejected") {
        saveDraft("We could not confirm submission with the atelier (" + e.message +
          "). This draft is stored only on your device. If the connection was interrupted after sending, contact the atelier before submitting again.");
      } else {
        setErrors([messageOf(e)]);
      }
    } finally {
      submitLock.current = false;
      setSubmitting(false);
      onBusy(false);
    }
  }

  const metal = metals[design.metal], gem = gems[design.gem];
  const breakdownLabels: [keyof import("./model").Valuation["breakdown"], string][] = [
    ["base_craft_usd", "Atelier craftsmanship"], ["metal_value_usd", "Precious metal"],
    ["gemstone_value_usd", "Center stone"], ["pave_halo_usd", "Diamond pavé halo"],
    ["engraving_usd", "Engraving"], ["certification_usd", "Certification"],
    ["insured_delivery_usd", "Insured delivery"],
  ];

  return <div className="layout">
    <fieldset className="card form-card" disabled={submitting}>
      <legend className="sr-only">Design your jewel</legend>
      <p className="eyebrow">01 / Design</p>
      <h2>Your jewel</h2>
      <div className="grid">
        <Select<Piece> name="Piece" value={design.piece} options={options(pieces)} onChange={v => update("piece", v)} />
        <Select<Metal> name="Precious metal" value={design.metal} options={options(metals)} onChange={v => update("metal", v)} />
        <Select<Gem> name="Center stone" value={design.gem} options={options(gems)} onChange={v => update("gem", v)} />
        <Input name="Carat weight" type="number" min={0.25} max={12} step={0.05}
          value={Number.isNaN(design.carat) ? "" : design.carat} onChange={v => update("carat", v === "" ? NaN : Number(v))} />
        <Select<Clarity> name="Clarity" value={design.clarity}
          options={[["FL", "Flawless"], ["VVS1", "VVS1"], ["VS1", "VS1"], ["ATELIER_SELECT", "Atelier Select"]]}
          onChange={v => update("clarity", v)} />
        <Select name="Setting" value={design.halo ? "halo" : "solitaire"}
          options={[["solitaire", "Cathedral Solitaire"], ["halo", "Micro-Pavé Halo"]]}
          onChange={v => update("halo", v === "halo")} />
      </div>

      <h3 className="section-divider">Fit & inscription</h3>
      <div className="grid">
        {design.piece === "ring" && <>
          <Select<SizeSystem> name="Sizing system" value={design.sizeSystem}
            options={[["US", "US / Canada"], ["UK", "UK / Australia"], ["EU", "Europe (EU)"], ["JP", "Japan (JP)"]]}
            onChange={changeSystem} />
          <Select name="Ring size" value={design.sizeUs}
            options={sizeChoices(design.sizeSystem).map(s => [s.us, sizeLabel(s, design.sizeSystem)] as const)}
            onChange={v => update("sizeUs", v)} />
        </>}
        <Input name="Band width (mm)" type="number" min={1.2} max={14} step={0.1}
          value={Number.isNaN(design.bandWidth) ? "" : design.bandWidth}
          onChange={v => update("bandWidth", v === "" ? NaN : Number(v))} />
        {design.piece === "ring" && <label className="check align-end">
          <input type="checkbox" checked={design.comfortFit} onChange={e => update("comfortFit", e.target.checked)} />
          Comfort-fit band
        </label>}
        <Input name="Engraving (optional)" value={design.engraving} maxLength={48}
          placeholder="A few words for eternity" onChange={v => update("engraving", v)} />
        <Select<Font> name="Engraving font" value={design.font} options={options(fonts)} onChange={v => update("font", v)} />
      </div>
      <p className="small muted">{[...design.engraving.trim()].length}/24 characters. Use Celestial Italic for ★ ☆ ☾ ✦ ♡.</p>

      <h3 className="section-divider">Timing & delivery</h3>
      <div className="grid">
        <Select<Delivery> name="Delivery" value={design.delivery} options={options(deliveries)} onChange={v => update("delivery", v)} />
        <Select name="Workshop priority" value={design.priority}
          options={[["standard", "Standard"], ["priority_vault", "Priority vault"], ["bridal_rush", "Bridal rush"]]}
          onChange={v => update("priority", v)} />
        <Input name="Needed by (optional)" type="date" min={today()} value={design.neededBy} onChange={v => update("neededBy", v)} />
        <Select name="Insurance territory" value={design.territory} options={options(territories)} onChange={v => update("territory", v)} />
      </div>
      {errors.length > 0 && <div className="error notice" role="alert">{errors.map(e => <p key={e}>{e}</p>)}</div>}
      <button className="primary full" type="button" onClick={calculate} disabled={busy}>
        {busy ? "Preparing your proposal…" : proposal ? "Refresh proposal" : "Prepare my proposal"}
      </button>
    </fieldset>

    <div className="stack">
      <section className="preview" aria-label="Design preview">
        <div className="stars" aria-hidden="true">✧　·　✦　·　✧</div>
        <svg viewBox="0 0 320 220" role="img" aria-label={metal.name + " " + gem.name + " " + pieces[design.piece].name}>
          <defs>
            <linearGradient id="metal" x1="0" x2="1" y1="0" y2="1">
              <stop offset="0" stopColor={metal.color} /><stop offset=".5" stopColor="#fffaf0" /><stop offset="1" stopColor={metal.color} />
            </linearGradient>
            <radialGradient id="gem"><stop offset="0" stopColor="#fff" /><stop offset=".45" stopColor={gem.color} /><stop offset="1" stopColor={gem.color} stopOpacity=".65" /></radialGradient>
          </defs>
          {design.piece === "necklace" && <path d="M65 8 Q160 190 255 8" fill="none" stroke="url(#metal)" strokeWidth="3" />}
          {design.piece === "ring" && <><ellipse cx="160" cy="137" rx="62" ry="67" fill="none" stroke="url(#metal)" strokeWidth={Math.max(5, Math.min(22, (design.bandWidth || 3) * 3))} /><path d="M130 89 L145 66 H175 L190 89" fill="none" stroke="url(#metal)" strokeWidth="6" /></>}
          {design.piece === "bracelet" && <path d="M82 87 A78 75 0 1 0 238 87" fill="none" stroke="url(#metal)" strokeWidth="15" strokeLinecap="round" />}
          {design.piece === "earrings" && <g fill="none" stroke="url(#metal)" strokeWidth="3"><circle cx="88" cy="65" r="16"/><path d="M88 81 L88 122"/><circle cx="88" cy="137" r="15" fill="url(#gem)"/><circle cx="232" cy="65" r="16"/><path d="M232 81 L232 122"/><circle cx="232" cy="137" r="15" fill="url(#gem)"/></g>}
          {design.piece !== "earrings" && <g transform={"translate(160 " + (design.piece === "necklace" ? 124 : 61) + ")"}>
            {design.halo && Array.from({ length: 12 }, (_, i) => <circle key={i} cx={Math.cos(i * Math.PI / 6) * 39} cy={Math.sin(i * Math.PI / 6) * 39} r="6" fill="#f5efdf" />)}
            {design.gem === "pearl" ? <circle r="29" fill="url(#gem)" /> :
              <g stroke={metal.color} strokeWidth="1.5"><polygon points="-28,-12 -15,-29 15,-29 28,-12 0,30" fill="url(#gem)" /><path d="M-28 -12 H28 M-15 -29 L-8 -12 L0 30 L8 -12 L15 -29" fill="none" opacity=".6"/></g>}
          </g>}
        </svg>
        <p className="inscription">{design.engraving.trim() || "Forged in moonlight"}</p>
        <p className="small muted">{metal.name} · {Number.isFinite(design.carat) ? design.carat.toFixed(2) : "—"} ct {gem.name}</p>
      </section>

      {confirmation && <section className={"card confirmation " + (confirmation.warning ? "caution" : "")} role="status">
        <h2>{confirmation.title}</h2>
        {confirmation.lines.map((l, i) => <p key={i}>{l}</p>)}
        <a href="#tracking">View tracking & saved drafts →</a>
      </section>}

      {!proposal && !confirmation && <section className="card empty">
        <p className="eyebrow">02 / Proposal</p>
        <h2>{busy ? "Consulting the atelier…" : "A proposal made for you"}</h2>
        <p className="muted">Your proposal brings together an itemized valuation, gemstone care advice, sizing, engraving checks, and a workshop schedule. Preparing it does not reserve workshop time.</p>
      </section>}

      {proposal && <div className="stack" aria-live="polite">
        <Panel title="Commission valuation" result={proposal.valuation}>{v => <>
          <p className="price">{money(v.total_usd)}</p>
          <dl className="rows">{breakdownLabels.filter(([k]) => v.breakdown[k] > 0).map(([k, l]) =>
            <div key={k}><dt>{l}</dt><dd>{money(v.breakdown[k])}</dd></div>)}</dl>
          <dl className="facts">
            <div><dt>Estimated weight</dt><dd>{v.estimated_weight_grams} g</dd></div>
            <div><dt>Quoted lead time</dt><dd>{v.lead_time_weeks} weeks</dd></div>
            <div><dt>Hallmark preview</dt><dd className="mono">{v.hallmark_preview}</dd></div>
          </dl>
        </>}</Panel>

        {proposal.sizing && <Panel title="Ring size" result={proposal.sizing}>{s => {
          const row = s.comfortFit?.recommended ?? s.conversion.equivalents;
          return <>
            <dl className="facts">
              <div><dt>US</dt><dd>{row.us}</dd></div><div><dt>UK</dt><dd>{row.uk}</dd></div>
              <div><dt>EU</dt><dd>{row.eu}</dd></div><div><dt>JP</dt><dd>{row.jp}</dd></div>
            </dl>
            <p className="small muted">Inner diameter {row.diameterMm} mm · Circumference {row.circumferenceMm} mm</p>
            {s.conversion.note && <p className="small">{s.conversion.note}</p>}
            {s.comfortFit?.note && <p className="small">{s.comfortFit.note}</p>}
          </>;
        }}</Panel>}

        {proposal.engraving && <Panel title="Engraving" result={proposal.engraving}>{e => <>
          {e.valid && <p className="success">“{e.normalizedText}” is ready for engraving.</p>}
          <p className="small muted">{e.characterCount} of {e.maxCharacters} characters · {label(e.technique)}</p>
          {e.errors.map(x => <p className="error" key={x}>{x}</p>)}
          {e.warnings.map(x => <p className="warning" key={x}>{x}</p>)}
        </>}</Panel>}

        <Panel title="Gemstone appraisal & care" result={proposal.gemology}>{g => <>
          {g.valuation ? <dl className="facts">
            <div><dt>Replacement value</dt><dd>{money(g.valuation.retail_replacement_value_usd)}</dd></div>
            <div><dt>Fair market value</dt><dd>{money(g.valuation.fair_market_value_usd)}</dd></div>
            <div><dt>Annual insurance</dt><dd>{money(g.valuation.annual_insurance_estimate_usd)}</dd></div>
          </dl> : <p className="muted">Insurance values require a connection to the gemology atelier. General care advice is shown below.</p>}
          {g.valuation?.sovereign_vault_recommended && <p className="small">Secure vault storage is recommended for this piece.</p>}
          <p>{g.care_advisory.care_notes}</p>
          <dl className="facts">
            <div><dt>Mohs hardness</dt><dd>{g.care_advisory.mohs_hardness}</dd></div>
            <div><dt>Ultrasonic cleaning</dt><dd>{g.care_advisory.ultrasonic_safe ? "Suitable" : "Avoid"}</dd></div>
            <div><dt>Steam cleaning</dt><dd>{g.care_advisory.steam_clean_safe ? "Suitable" : "Avoid"}</dd></div>
            <div><dt>Prong inspection</dt><dd>Every {g.care_advisory.prong_inspection_interval_months} months</dd></div>
          </dl>
          {g.care_advisory.requires_rhodium_replating && <p className="small muted">Plan rhodium replating every {g.care_advisory.rhodium_replating_interval_months ?? 18} months.</p>}
        </>}</Panel>

        <Panel title="Workshop schedule" result={proposal.production}>{p => <>
          <ProductionView plan={p} offline={proposal.production.state !== "live"} />
          <p className="small muted">Workshop dates are estimates until you reserve capacity. The quoted lead time also allows for client review and delivery.</p>
        </>}</Panel>

        <form className="card" onSubmit={e => { e.preventDefault(); void submit(); }} noValidate>
          <p className="eyebrow">03 / Confirmation</p>
          <h2>{proposalComplete(proposal) ? "Commission this jewel" : "Save this design"}</h2>
          {proposalComplete(proposal) ? <>
            <fieldset disabled={submitting} className="plain">
              <div className="grid">
                <Input name="Full name" value={name} onChange={setName} required autoComplete="name" maxLength={120} />
                <Input name="Email address" type="email" value={email} onChange={setEmail} required autoComplete="email" maxLength={200} />
              </div>
              <label className="check"><input type="checkbox" checked={reserve} onChange={e => setReserve(e.target.checked)} />Reserve workshop capacity with this commission</label>
            </fieldset>
            <button className="primary full" disabled={submitting || !canSubmit(proposal)}>{submitting ? "Registering commission…" : "Register commission"}</button>
          </> : <>
            <p className="muted">{proposal.valuation.state === "live" || canSubmit(proposal)
              ? "Some atelier services are unavailable. Save your design and refresh the proposal when all services are connected to register the commission."
              : "Correct the design details before registering a commission."}</p>
            {canSubmit(proposal)
              ? <button className="primary full" type="button" onClick={() => saveDraft()}>Save draft on this device</button>
              : <p className="error">Resolve the highlighted design issues and prepare a new proposal.</p>}
            <button className="secondary full" type="button" onClick={calculate} disabled={busy}>Retry live proposal</button>
          </>}
          <button className="secondary full" type="button" onClick={() => downloadJson("silver-cloud-proposal.json", {
            createdAt: new Date().toISOString(), ...proposal,
          })}>Download proposal</button>
        </form>
      </div>}
    </div>
  </div>;
}

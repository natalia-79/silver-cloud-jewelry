import { useId, type ReactNode } from "react";
import type { Sourced } from "./http";
import { dateLabel, label, money, metals, type Production, type RepairEstimate } from "./model";

export type SaveHandler = (record: import("./storage").SavedRecord) => void;

export function Select<T extends string>({ name, value, onChange, options, disabled }: {
  name: string; value: T; onChange: (value: T) => void;
  options: readonly (readonly [T, string])[]; disabled?: boolean;
}) {
  const id = useId();
  return <div className="field"><label htmlFor={id}>{name}</label>
    <select id={id} value={value} disabled={disabled} onChange={e => onChange(e.target.value as T)}>
      {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
    </select>
  </div>;
}

export function Input({ name, value, onChange, type = "text", ...rest }: {
  name: string; value: string | number; onChange: (value: string) => void;
  type?: string; min?: number | string; max?: number | string; step?: number | string;
  maxLength?: number; required?: boolean; placeholder?: string; autoComplete?: string;
}) {
  const id = useId();
  return <div className="field"><label htmlFor={id}>{name}</label>
    <input id={id} type={type} value={value} onChange={e => onChange(e.target.value)} {...rest} />
  </div>;
}

export function Panel<T>({ title, result, children }: {
  title: string; result: Sourced<T>; children: (data: T) => ReactNode;
}) {
  return <section className="card result">
    <div className="card-heading">
      <h3>{title}</h3>
      <span className={"badge " + result.state}>
        {result.state === "live" ? "Live atelier" : result.state === "offline" ? "Offline estimate" : "Needs attention"}
      </span>
    </div>
    {result.state === "error"
      ? <p className="error" role="alert">{result.reason}</p>
      : <>{result.state === "offline" && <p className="muted small">{result.reason} Showing a browser estimate.</p>}
        {children(result.data)}</>}
  </section>;
}

export function ProductionView({ plan, offline = false }: { plan: Production; offline?: boolean }) {
  return <>
    {plan.reference && <p className="reference">{plan.reference}</p>}
    {plan.status && <p>Status: <strong>{label(plan.status)}</strong></p>}
    <dl className="facts">
      <div><dt>{offline ? "Indicative dispatch" : "Estimated dispatch"}</dt><dd>{dateLabel(plan.dispatchDate)}</dd></div>
      <div><dt>Working days</dt><dd>{plan.businessDays}</dd></div>
    </dl>
    {plan.neededBy && <p className={plan.meetsNeededBy ? "success" : "warning"}>
      {plan.meetsNeededBy ? "On time for " : "Later than your requested date, "}{dateLabel(plan.neededBy)}.
    </p>}
    {plan.stages.length > 0 && <ol className="timeline">
      {plan.stages.map(s => <li key={s.stage}>
        <strong>{s.label}</strong>
        <span>{dateLabel(s.startDate)}{s.endDate !== s.startDate ? " – " + dateLabel(s.endDate) : ""}</span>
      </li>)}
    </ol>}
  </>;
}

export function RepairView({ estimate }: { estimate: RepairEstimate }) {
  return <div>
    <p>Coverage: <strong>{label(estimate.coverage)}</strong></p>
    {estimate.eligibility.reasons.map((r, i) => <p className="muted" key={i}>{r}</p>)}
    <div className="table-wrap"><table>
      <thead><tr><th>Operation</th><th>Price</th><th>Covered</th><th>You pay</th></tr></thead>
      <tbody>{estimate.lines.map((l, i) => <tr key={l.operation + i}>
        <td>{l.displayName}{l.quantity > 1 ? " × " + l.quantity : ""}</td>
        <td>{money(l.listPriceUsd)}</td><td>{money(l.coveredUsd)}</td><td>{money(l.clientPaysUsd)}</td>
      </tr>)}</tbody>
      <tfoot><tr><th>Total</th><th>{money(estimate.listTotalUsd)}</th><th>{money(estimate.coveredTotalUsd)}</th><th>{money(estimate.clientTotalUsd)}</th></tr></tfoot>
    </table></div>
    <p className="small muted">Estimated ready date: {dateLabel(estimate.estimatedReadyDate)} · {estimate.estimatedBenchDays} working days</p>
  </div>;
}

export function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function metalName(id: string): string {
  return id in metals ? metals[id as keyof typeof metals].name : label(id);
}

export function options<T extends string>(map: Record<T, string | { name: string }>): [T, string][] {
  return (Object.keys(map) as T[]).map(k => {
    const v = map[k];
    return [k, typeof v === "string" ? v : v.name];
  });
}

"use client";

import { DOC_FIELDS, PAY_LINE_CATEGORIES, type DocType, type FieldValue } from "@mt/schemas";
import { DOC_NAME, fieldKey, lineKey, STATUS_TEXT, type CaseRow, type Edits, type FieldView } from "@/lib/desk/compute";
import { RULES } from "@/lib/desk/deps";
import type { Gate } from "@/lib/desk/gate-logic";
import { uploadImages } from "./UploadTray";

const sgd = (n: number) => `S$${n.toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const ORDER: DocType[] = ["ipa", "timecard", "payslip", "bank"];

export function WorkerPanel({
  row,
  edits,
  sample,
  onEdit,
  onReset,
  onClose,
}: {
  row: CaseRow;
  gate: Gate;
  edits: Edits;
  sample: boolean;
  onEdit: (key: string, v: FieldValue) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const r = row.result;
  const anyEdit = row.fields.some((f) => f.edited) || row.lines.some((l) => l.edited);
  const truth = row.truth;
  return (
    <div className="wp-scrim" onClick={onClose}>
      <aside className="wp" onClick={(e) => e.stopPropagation()}>
        <header className="wp-head">
          <div>
            <p className="wp-id">
              {row.workerId}, {new Date(`${row.month}-01T00:00:00Z`).toLocaleDateString("en-SG", { month: "long", year: "numeric", timeZone: "UTC" })}
              {sample && <span className="d-tag">Sample data</span>}
            </p>
            <p className="wp-owed num">
              {row.owed > 0 ? `${sgd(row.owed)} owed` : "Nothing owed"} <span className={`d-status s-${row.status}`}>{STATUS_TEXT[row.status]}</span>
            </p>
            <p className="wp-sub">
              Required {sgd(row.requiredNet)}, paid {sgd(row.paid)}
              {row.lateDays > 0 && `, salary ${row.lateDays} days late`}
            </p>
          </div>
          <div className="wp-actions">
            {anyEdit && (
              <button className="d-link" onClick={onReset}>
                Undo my edits
              </button>
            )}
            <button className="d-btn d-btn-ghost" onClick={onClose}>
              Close
            </button>
          </div>
        </header>

        {truth && (
          <div className="wp-truth">
            <b>Sample truth, for the demo only:</b> true owed {sgd(truth.owed)} (case: {truth.caseType.replace(/_/g, " ")}). This result is{" "}
            {Math.abs(truth.owed - row.owed) <= 1 ? "within S$1 of it" : `off by ${sgd(Math.abs(truth.owed - row.owed))}`}.
          </div>
        )}

        {row.checks.length > 0 && (
          <div className="wp-checks">
            <p className="wp-h">{row.status === "needs_check" ? "A person must check" : "Notes"}</p>
            <ul>
              {row.checks.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="wp-docs">
          {ORDER.map((t) => {
            const doc = row.docs.find((d) => d.docType === t);
            const fields = row.fields.filter((f) => f.docType === t);
            if (!doc && t !== "bank") return (
              <section className="wp-doc wp-missing" key={t}>
                <p className="wp-h">{cap(DOC_NAME[t])}</p>
                <p className="d-fine">Not in the batch.</p>
              </section>
            );
            const img = doc ? (doc.image ?? uploadImages.get(doc.id)) : undefined;
            return (
              <section className="wp-doc" key={t}>
                <div className="wp-img">
                  {img ? (
                    <a href={img} target="_blank" rel="noreferrer">
                      <img src={img} alt={`${DOC_NAME[t]} of ${row.workerId}`} />
                    </a>
                  ) : (
                    <div className="wp-noimg">No {DOC_NAME[t]}. If the salary was paid in cash, enter the amount and the date.</div>
                  )}
                </div>
                <div className="wp-fields">
                  <p className="wp-h">
                    {cap(DOC_NAME[t])}
                    {doc && <span className="wp-model">{doc.model}{doc.second ? `, checked by ${doc.second.model}` : ""}</span>}
                  </p>
                  {doc?.error && <p className="d-msg">Read failed: {doc.error}</p>}
                  <table className="wp-ftable">
                    <tbody>
                      {fields.map((f) => (
                        <FieldRow key={f.name} f={f} onEdit={onEdit} />
                      ))}
                    </tbody>
                  </table>
                  {t === "payslip" && row.lines.length > 0 && (
                    <table className="wp-lines">
                      <thead>
                        <tr>
                          <th>Line on the payslip</th>
                          <th className="r">Amount</th>
                          <th>Category</th>
                        </tr>
                      </thead>
                      <tbody>
                        {row.lines.map((l) => (
                          <tr key={l.index} className={l.category === "unclear" || l.category === "deduction_banned" ? "warn" : ""}>
                            <td>
                              {l.label}
                              <div className="d-sub">{l.side}{l.note ? `. ${l.note}` : ""}</div>
                            </td>
                            <td className="r num">{l.side === "deduction" ? "-" : ""}{l.amount.toFixed(2)}</td>
                            <td>
                              <select value={l.category} onChange={(e) => onEdit(lineKey(l.docId, l.index), e.target.value)}>
                                {PAY_LINE_CATEGORIES.map((c) => (
                                  <option key={c} value={c}>
                                    {c.replace(/_/g, " ")}
                                  </option>
                                ))}
                              </select>
                              <div className="d-sub">{l.edited ? "set by you" : `${Math.round(l.confidence * 100)}%. ${l.reason}`}</div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </section>
            );
          })}
        </div>

        <section className="wp-calc">
          <p className="wp-h">The calculation</p>
          <table className="wp-ctable">
            <tbody>
              {r.lines.map((l, i) => (
                <tr key={i}>
                  <td>
                    {l.label}
                    <div className="d-sub">{l.formula}</div>
                  </td>
                  <td className="r num">{sgd(l.amount)}</td>
                  <td className="rule">
                    <RuleRef id={l.ruleId} />
                  </td>
                </tr>
              ))}
              {r.deductions
                .filter((d) => d.flagged > 0 || d.disallowed > 0)
                .map((d, i) => (
                  <tr key={`d${i}`} className="warn">
                    <td>
                      Not allowed or not clear: {d.label}
                      <div className="d-sub">{d.note}</div>
                    </td>
                    <td className="r num">{sgd(d.flagged + d.disallowed)}</td>
                    <td className="rule">
                      <RuleRef id={d.ruleId} />
                    </td>
                  </tr>
                ))}
              <tr className="tot">
                <td>Required net pay</td>
                <td className="r num">{sgd(r.requiredNet)}</td>
                <td />
              </tr>
              <tr>
                <td>Paid (bank credit{r.paid > 0 ? "" : ": none found"})</td>
                <td className="r num">{sgd(r.paid)}</td>
                <td className="rule">
                  <RuleRef id="pay_deadline" />
                </td>
              </tr>
              <tr className="tot">
                <td>Difference</td>
                <td className="r num">{sgd(r.difference)}</td>
                <td />
              </tr>
            </tbody>
          </table>
          {r.flags.filter((f) => f.severity !== "info").length > 0 && (
            <ul className="wp-flags">
              {r.flags
                .filter((f) => f.severity !== "info")
                .map((f, i) => (
                  <li key={i} className={`sev-${f.severity}`}>
                    {f.message}
                  </li>
                ))}
            </ul>
          )}
        </section>
      </aside>
    </div>
  );
}

function FieldRow({ f, onEdit }: { f: FieldView; onEdit: (key: string, v: FieldValue) => void }) {
  const spec = DOC_FIELDS[f.docType].find((s) => s.name === f.name);
  const numeric = spec?.kind === "money" || spec?.kind === "number";
  const state = f.edited ? "edited" : f.accepted ? "ok" : f.critical ? "check" : "plain";
  const commit = (raw: string) => {
    const v: FieldValue = raw.trim() === "" ? null : numeric ? Number(raw) : raw.trim();
    if (numeric && v !== null && Number.isNaN(v)) return;
    if (v === f.value) return;
    onEdit(fieldKey(f.docId, f.name), v);
  };
  return (
    <tr className={`fs-${state}`}>
      <td className="fl">
        {f.label}
        {f.critical && <span className="crit">critical</span>}
      </td>
      <td className="fv">
        {numeric ? (
          <input
            key={`${f.docId}-${f.name}-${String(f.value)}`}
            defaultValue={f.value === null ? "" : String(f.value)}
            inputMode="decimal"
            onBlur={(e) => commit(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          />
        ) : (
          // Text values (names of firms) can be long: a box that wraps, so nothing is clipped.
          <textarea
            key={`${f.docId}-${f.name}-${String(f.value)}`}
            defaultValue={f.value === null ? "" : String(f.value)}
            rows={String(f.value ?? "").length > 20 ? 2 : 1}
            onBlur={(e) => commit(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                (e.target as HTMLTextAreaElement).blur();
              }
            }}
          />
        )}
      </td>
      <td className="fc">
        {f.edited ? "edited" : `${Math.round(f.confidence * 100)}%`}
        {!f.edited && f.agree === false && <div className="d-sub">2nd reading: {String(f.secondValue ?? "blank")}</div>}
        {!f.edited && !f.accepted && f.reason && f.agree !== false && <div className="d-sub">{f.reason}</div>}
      </td>
    </tr>
  );
}

function RuleRef({ id }: { id: string }) {
  const rule = RULES[id];
  if (!rule) return <span className="d-sub">{id}</span>;
  return (
    <a href={rule.url} target="_blank" rel="noreferrer" title={rule.plain}>
      {rule.source}
      {!rule.verified && <span className="unv"> not verified</span>}
    </a>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

"use client";
import Link from "next/link";
import { money, RULES } from "@mt/pay-rules";
import { todayIso } from "@/lib/compute";
import { useStore } from "@/lib/store";
import { DOC_ORDER } from "@/lib/samples";
import { useT } from "./bits";
import { useComputed } from "./Result";

const fmtDate = (d: string | null) =>
  d ? new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "";

export function ClaimView() {
  const s = useStore();
  const { t } = useT();
  const c = useComputed();
  if (!c) {
    return (
      <section className="view">
        <p className="empty">{t("payday.empty")}</p>
        <Link className="btn btn-amber" href="/">
          {t("nav.chat")}
        </Link>
      </section>
    );
  }
  const r = c.result;
  const cl = c.claims;
  const ipa = s.docs.ipa?.fields;
  const sample = Object.values(s.docs).some((d) => d?.sample);
  const name = ipa?.workerName?.value ? String(ipa.workerName.value) : "";
  const employer = ipa?.employerName?.value ? String(ipa.employerName.value) : "";
  const rulesUsed = Array.from(new Set([...r.lines.map((l) => l.ruleId), ...r.deductions.map((d) => d.ruleId), "pay_deadline", "principal_claim", "tadm_claim"]));
  return (
    <section className="view claim">
      <div className="claim-tools no-print">
        <button className="btn btn-amber" onClick={() => window.print()}>
          {t("btn.print")}
        </button>
      </div>
      <article className="pack">
        <header className="pack-head">
          <div className="mark mark-print">
            Pay<span>Trail</span>
          </div>
          <div className="pack-title">
            <h1>{t("claim.title")}</h1>
            <p>
              {name || "Worker"}
              {employer ? `, ${employer}` : ""}. Salary period {fmtDate(c.period.start)} to {fmtDate(c.period.end)}. Made on {fmtDate(todayIso())}.
            </p>
            {sample ? <p className="pack-sample">Sample data. Every person and firm on this page is fictional.</p> : null}
          </div>
        </header>

        <div className="pack-count">
          <div className={`count ${cl.principalClaimOpen ? "" : "is-passed"}`}>
            <span className="count-n num">{Math.max(0, cl.principalClaimDaysLeft)}</span>
            <span className="count-t">
              {cl.principalClaimOpen ? t("claim.daysLeft", { days: cl.principalClaimDaysLeft }) : t("claim.passed")}
              <small> ({fmtDate(cl.principalClaimDeadline)})</small>
            </span>
          </div>
          <div className="pack-limits">
            <p>{cl.tadmDeadline ? t("claim.tadm", { date: fmtDate(cl.tadmDeadline) }) : null}</p>
            <p className="small">Time limits at TADM: 1 year after the claim arose while still employed; 6 months after the last day of work.</p>
          </div>
        </div>

        <div className="pack-sum">
          <div>
            <span>{t("payday.required")}</span>
            <b className="num">{money(r.requiredNet)}</b>
          </div>
          <div>
            <span>{t("payday.paid")}</span>
            <b className="num">{money(r.paid)}</b>
          </div>
          <div className="pack-diff">
            <span>{t("payday.diff")}</span>
            <b className="num">{money(r.difference)}</b>
          </div>
        </div>
        {r.flaggedDeductions > 0 ? (
          <p className="small">
            If the flagged deductions are allowed, the difference is {money(r.differenceIfFlaggedAllowed)}.
          </p>
        ) : null}

        <h2>Hours and rates</h2>
        <table className="pack-table">
          <tbody>
            <tr>
              <td>Days worked</td>
              <td className="num">{r.daysWorked}</td>
            </tr>
            <tr>
              <td>Overtime hours</td>
              <td className="num">{r.overtimeHours}</td>
            </tr>
            <tr>
              <td>Basic monthly salary (IPA)</td>
              <td className="num">{money(c.card.basicMonthlySalary)}</td>
            </tr>
            <tr>
              <td>Hourly basic rate</td>
              <td className="num">S${c.card.hourlyBasicRate.toFixed(4)}</td>
            </tr>
            <tr>
              <td>Overtime hour rate</td>
              <td className="num">S${c.card.overtimeHourRate.toFixed(4)}</td>
            </tr>
            <tr>
              <td>Hours source</td>
              <td>{c.hoursSource === "card" ? "Time card photo" : "Worker's own daily log"}</td>
            </tr>
            <tr>
              <td>Salary credited</td>
              <td>
                {fmtDate(s.docs.bank?.fields?.creditDate?.value ? String(s.docs.bank.fields.creditDate.value) : null)}
                {r.latePayment.salaryDaysLate ? `, ${r.latePayment.salaryDaysLate} days after the due date ${fmtDate(r.latePayment.salaryDueDate)}` : ""}
              </td>
            </tr>
          </tbody>
        </table>

        <h2>Calculation</h2>
        <table className="pack-table">
          <tbody>
            {r.lines.map((l, i) => (
              <tr key={i}>
                <td>
                  {l.label}
                  <div className="small num">{l.formula}</div>
                </td>
                <td className="small">{RULES[l.ruleId]?.source}</td>
                <td className="num right">{money(l.amount)}</td>
              </tr>
            ))}
            {r.deductions.map((d, i) => (
              <tr key={`d${i}`}>
                <td>
                  Payslip deduction: {d.label}
                  <div className="small">{d.note}</div>
                </td>
                <td className="small">{RULES[d.ruleId]?.source}</td>
                <td className="num right">
                  {money(d.amount)}
                  <div className="small">{d.disallowed > 0 ? "not allowed" : d.flagged > 0 ? "to ask" : "allowed"}</div>
                </td>
              </tr>
            ))}
            <tr className="total">
              <td colSpan={2}>Required after allowed deductions</td>
              <td className="num right">{money(r.requiredNet)}</td>
            </tr>
          </tbody>
        </table>
        {c.lowFields.length ? <p className="pack-warn">Some fields were not read clearly ({c.lowFields.join(", ")}). Please check with a case officer.</p> : null}

        <h2>Documents</h2>
        <div className="pack-docs">
          {DOC_ORDER.map((d) =>
            s.docs[d]?.thumb ? (
              <figure key={d}>
                <img src={s.docs[d]!.thumb} alt="" />
                <figcaption>{t(`doc.${d}`)}</figcaption>
              </figure>
            ) : null,
          )}
        </div>

        <h2>{t("claim.where")}</h2>
        <ul className="pack-where">
          <li>
            <b>{t("claim.mwc")}</b>: help with the claim and with the main contractor.
          </li>
          <li>
            <b>{t("claim.tadmName")}</b>: files the salary claim.
          </li>
        </ul>
        <p className="small">{t("claim.bring")}</p>

        <h2>Rules used</h2>
        <ul className="pack-rules small">
          {rulesUsed.map((id) =>
            RULES[id] ? (
              <li key={id}>
                <b>{RULES[id].title}</b>: {RULES[id].plain} ({RULES[id].source}){RULES[id].verified ? "" : " Check this rule."}
              </li>
            ) : null,
          )}
        </ul>
        <p className="small">Computed by PayTrail from the documents above. This is a calculation to help a claim, not legal advice.</p>
      </article>
    </section>
  );
}

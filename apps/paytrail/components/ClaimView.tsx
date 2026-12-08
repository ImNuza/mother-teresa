"use client";
import Link from "next/link";
import { money, RULES } from "@mt/pay-rules";
import { owed, todayIso } from "@/lib/compute";
import { fmtDate, localize } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { DOC_ORDER } from "@/lib/samples";
import { NativeCheck, useT } from "./bits";
import { CorrectedNote, NotReadBox, useComputed } from "./Result";

export function ClaimView() {
  const s = useStore();
  const { lang, t } = useT();
  const c = useComputed();
  if (!c) {
    return (
      <section className="view">
        <NotReadBox />
        <p className="empty">{t("payday.empty")}</p>
        <Link className="btn btn-amber" href="/">
          {t("nav.chat")}
        </Link>
      </section>
    );
  }
  const d = (iso: string | null | undefined) => fmtDate(lang, iso);
  const r = c.result;
  const o = owed(r);
  const cl = c.claims;
  const ipa = s.docs.ipa?.fields;
  const sample = Object.values(s.docs).some((x) => x?.sample);
  const name = ipa?.workerName?.value ? String(ipa.workerName.value) : "";
  const employer = ipa?.employerName?.value ? String(ipa.employerName.value) : "";
  const rulesUsed = Array.from(new Set([...r.lines.map((l) => l.ruleId), ...r.deductions.map((x) => x.ruleId), "pay_deadline", "principal_claim", "tadm_claim"]));
  // The safe date (end of the salary period + 60 days) is the main countdown. The later date is secondary.
  const safeOpen = cl.principalClaimDaysLeftEarliest >= 0;
  const creditDate = s.docs.bank?.fields?.creditDate?.value ? String(s.docs.bank.fields.creditDate.value) : null;
  return (
    <section className="view claim">
      <div className="claim-tools no-print">
        <button className="btn btn-amber" onClick={() => window.print()}>
          {t("btn.print")}
        </button>
        <NativeCheck />
      </div>
      <article className="pack">
        <header className="pack-head">
          <div className="mark mark-print">
            Pay<span>Trail</span>
          </div>
          <div className="pack-title">
            <h1>{t("claim.title")}</h1>
            <p>
              {name || t("claim.worker")}
              {employer ? `, ${employer}` : ""}. {t("claim.period", { start: d(c.period.start), end: d(c.period.end), today: d(todayIso()) })}
            </p>
            {sample ? <p className="pack-sample">{t("claim.sample")}</p> : null}
          </div>
        </header>

        <div className="pack-count">
          <div className={`count ${safeOpen ? "" : "is-passed"}`}>
            <span className="count-n num">{Math.max(0, cl.principalClaimDaysLeftEarliest)}</span>
            <span className="count-t">
              {safeOpen ? t("claim.safe", { date: d(cl.principalClaimDeadlineEarliest) }) : t("claim.passedSafe", { date: d(cl.principalClaimDeadlineEarliest) })}
            </span>
          </div>
          <div className="pack-limits">
            {cl.principalClaimOpen ? (
              <p className="small">{t("claim.later", { date: d(cl.principalClaimDeadline), days: cl.principalClaimDaysLeft })}</p>
            ) : (
              <p className="small">{t("claim.passed")}</p>
            )}
            <p>{cl.tadmDeadline ? t("claim.tadm", { date: d(cl.tadmDeadline) }) : null}</p>
            <p className="small">{t("claim.limits")}</p>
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
            <span>{o.isRange ? t("payday.atLeast") : t("payday.diff")}</span>
            <b className="num">{money(o.safe)}</b>
          </div>
        </div>
        {o.isRange ? <p className="small pack-upto">{t("payday.upTo", { high: money(o.high), label: o.flaggedLabels.join("', '") })}</p> : null}
        {r.paidLate ? <p className="pack-late">{t("payday.paidLate")}</p> : null}
        <CorrectedNote />

        <h2>{t("claim.hoursRates")}</h2>
        <table className="pack-table">
          <tbody>
            <tr>
              <td>{t("claim.daysWorked")}</td>
              <td className="num">{r.daysWorked}</td>
            </tr>
            <tr>
              <td>{t("claim.otHours")}</td>
              <td className="num">{r.overtimeHours}</td>
            </tr>
            <tr>
              <td>{t("claim.basicIpa")}</td>
              <td className="num">{money(c.card.basicMonthlySalary)}</td>
            </tr>
            <tr>
              <td>{t("claim.hourly")}</td>
              <td className="num">{money(c.card.hourlyBasicRate)}</td>
            </tr>
            <tr>
              <td>{t("claim.otRate")}</td>
              <td className="num">{money(c.card.overtimeHourRate)}</td>
            </tr>
            <tr>
              <td>{t("claim.hoursSource")}</td>
              <td>{c.hoursSource === "card" ? t("claim.srcCard") : t("claim.srcLog")}</td>
            </tr>
            <tr>
              <td>{t("claim.credited")}</td>
              <td>
                {d(creditDate)}
                {r.latePayment.salaryDaysLate ? `, ${t("claim.lateBy", { days: r.latePayment.salaryDaysLate, date: d(r.latePayment.salaryDueDate) })}` : ""}
              </td>
            </tr>
          </tbody>
        </table>

        <h2>{t("claim.calc")}</h2>
        <table className="pack-table">
          <tbody>
            {r.lines.map((l, i) => (
              <tr key={i}>
                <td>
                  {localize(lang, l.label)}
                  <div className="small num">{localize(lang, l.formula)}</div>
                </td>
                <td className="small">{RULES[l.ruleId]?.source}</td>
                <td className="num right">{money(l.amount)}</td>
              </tr>
            ))}
            {r.deductions.map((x, i) => (
              <tr key={`d${i}`}>
                <td>
                  {t("claim.dedPrefix")} {x.label}
                  {lang === "en" ? <div className="small">{x.note}</div> : null}
                </td>
                <td className="small">{RULES[x.ruleId]?.source}</td>
                <td className="num right">
                  {money(x.amount)}
                  <div className="small">{x.disallowed > 0 ? t("payday.notAllowed") : x.flagged > 0 ? t("payday.flagged") : t("payday.allowed")}</div>
                </td>
              </tr>
            ))}
            <tr className="total">
              <td colSpan={2}>{t("claim.requiredAfter")}</td>
              <td className="num right">{money(r.requiredNet)}</td>
            </tr>
          </tbody>
        </table>
        {c.lowFields.length ? <p className="pack-warn">{t("claim.lowFields", { count: c.lowFields.length })}</p> : null}

        <h2>{t("claim.documents")}</h2>
        <div className="pack-docs">
          {DOC_ORDER.map((x) =>
            s.docs[x]?.thumb ? (
              <figure key={x}>
                <img src={s.docs[x]!.thumb} alt="" />
                <figcaption>{t(`doc.${x}`)}</figcaption>
              </figure>
            ) : null,
          )}
        </div>

        <h2>{t("claim.where")}</h2>
        <ul className="pack-where">
          <li>
            <b>{t("claim.mwc")}</b>: {t("claim.mwcHelp")}
          </li>
          <li>
            <b>{t("claim.tadmName")}</b>: {t("claim.tadmHelp")}
          </li>
        </ul>
        <p className="small">{t("claim.bring")}</p>

        <h2>{t("claim.rulesUsed")}</h2>
        <ul className="pack-rules small">
          {rulesUsed.map((id) =>
            RULES[id] ? (
              <li key={id}>
                <b>{RULES[id].title}</b>: {RULES[id].plain} ({RULES[id].source}){RULES[id].verified ? "" : ` ${t("rule.check")}.`}
              </li>
            ) : null,
          )}
        </ul>
        <p className="small">{t("claim.footer")}</p>
      </article>
    </section>
  );
}

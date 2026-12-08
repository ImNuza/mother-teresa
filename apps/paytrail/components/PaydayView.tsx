"use client";
import Link from "next/link";
import { money } from "@mt/pay-rules";
import { useState } from "react";
import { missingDocs } from "@/lib/compute";
import { useStore } from "@/lib/store";
import { RuleSheet, useT } from "./bits";
import { ReadingCard } from "./ReadingCard";
import { Explanation, Verdict, useComputed } from "./Result";

export function PaydayView() {
  const s = useStore();
  const { t } = useT();
  const c = useComputed();
  const [open, setOpen] = useState<{ id: string; formula?: string; label?: string } | null>(null);
  if (!c) {
    const miss = missingDocs(s);
    return (
      <section className="view">
        <p className="empty">{t("payday.empty")}</p>
        <div className="missing">
          <div className="trio-label">{t("payday.missing")}</div>
          {miss.map((d) => (
            <div key={d} className="missing-doc">
              {t(`doc.${d}`)}
            </div>
          ))}
        </div>
        <Link className="btn btn-amber" href="/">
          {t("nav.chat")}
        </Link>
      </section>
    );
  }
  const r = c.result;
  return (
    <section className="view payday">
      <Verdict c={c} />
      <h2 className="sec">{t("payday.lines")}</h2>
      <p className="hint">{t("btn.seeWhy")}</p>
      <ul className="calc">
        {r.lines.map((l, i) => (
          <li key={i}>
            <button onClick={() => setOpen({ id: l.ruleId, formula: l.formula, label: l.label })}>
              <span className="calc-label">
                {l.label}
                <span className="calc-formula num">{l.formula}</span>
              </span>
              <span className={`calc-amt num ${l.amount < 0 ? "neg" : ""}`}>{money(l.amount)}</span>
            </button>
          </li>
        ))}
        <li className="calc-total">
          <span>{t("payday.required")}</span>
          <span className="num">{money(r.requiredNet)}</span>
        </li>
      </ul>

      {r.deductions.length ? (
        <>
          <h2 className="sec">{t("payday.deductions")}</h2>
          <ul className="calc deds">
            {r.deductions.map((d, i) => {
              const state = d.disallowed > 0 ? "bad" : d.flagged > 0 ? "warn" : "ok";
              return (
                <li key={i} className={`ded-${state}`}>
                  <button onClick={() => setOpen({ id: d.ruleId, label: `${d.label}: ${money(d.amount)}`, formula: d.note })}>
                    <span className="calc-label">
                      {d.label}
                      <span className={`ded-tag tag-${state}`}>
                        {state === "bad" ? t("payday.notAllowed") : state === "warn" ? t("payday.flagged") : t("payday.allowed")}
                      </span>
                    </span>
                    <span className="calc-amt num">{money(d.amount)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}

      <Explanation c={c} />

      {r.flags.length ? (
        <ul className="flags">
          {r.flags.map((f, i) => (
            <li key={i} className={`flag sev-${f.severity}`}>
              <button onClick={() => setOpen({ id: f.ruleId, label: f.message })}>{f.message}</button>
            </li>
          ))}
        </ul>
      ) : null}

      {r.difference > 1 ? (
        <Link className="btn btn-amber btn-wide" href="/claim">
          {t("btn.claim")}
        </Link>
      ) : null}

      <div className="docs-read">
        {(["payslip", "bank"] as const).map((d) => (s.docs[d]?.fields ? <ReadingCard key={d} docType={d} compact /> : null))}
      </div>
      <RuleSheet ruleId={open?.id ?? null} formula={open?.formula} label={open?.label} onClose={() => setOpen(null)} />
    </section>
  );
}

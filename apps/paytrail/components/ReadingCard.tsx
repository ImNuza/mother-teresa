"use client";
import { money } from "@mt/pay-rules";
import type { DocType, FieldValue } from "@mt/schemas";
import { useState } from "react";
import { fixField, useStore, type FieldState } from "@/lib/store";
import { useT } from "./bits";
import { fmtDate, fmtMonth, localize, type Lang } from "@/lib/i18n";

const show = (f: FieldState, lang: Lang): string => {
  if (f.value === null || f.value === "") return "";
  if (f.kind === "money" && typeof f.value === "number") return money(f.value);
  if (f.kind === "date") return fmtDate(lang, String(f.value));
  if (f.kind === "month") return fmtMonth(lang, String(f.value));
  return String(f.value);
};

const parse = (kind: string, raw: string): FieldValue => {
  const s = raw.trim();
  if (!s) return null;
  if (kind === "money" || kind === "number") {
    const n = Number(s.replace(/[^0-9.-]/g, ""));
    return Number.isFinite(n) ? n : null;
  }
  return s;
};

export function ReadingCard({ docType, compact = false }: { docType: DocType; compact?: boolean }) {
  const { docs } = useStore();
  const { t } = useT();
  const d = docs[docType];
  if (!d?.fields) return null;
  const fields = Object.entries(d.fields);
  const ok = fields.filter(([, f]) => f.passed).length;
  return (
    <div className="reading">
      <div className="reading-head">
        {d.thumb ? <img className="reading-thumb" src={d.thumb} alt="" /> : null}
        <div>
          <div className="reading-doc">{t(`doc.${docType}`)}</div>
          <div className={`reading-score ${ok === fields.length ? "is-ok" : "is-warn"}`}>
            <span className="num">{ok}</span>/<span className="num">{fields.length}</span>
          </div>
        </div>
      </div>
      <ul className="fields">
        {fields
          .filter(([, f]) => !compact || f.critical || !f.passed)
          .map(([name, f]) => (
            <FieldRow key={name} docType={docType} name={name} f={f} />
          ))}
      </ul>
    </div>
  );
}

function FieldRow({ docType, name, f }: { docType: DocType; name: string; f: FieldState }) {
  const { lang, t } = useT();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(f.value === null ? "" : String(f.value));
  const state = f.corrected ? "fixed" : f.passed ? "ok" : "check";
  return (
    <li className={`field field-${state}`}>
      <span className="field-dot" />
      <div className="field-body">
        <div className="field-label">{localize(lang, f.label)}</div>
        {editing ? (
          <form
            className="field-edit"
            onSubmit={(e) => {
              e.preventDefault();
              fixField(docType, name, parse(f.kind, draft));
              setEditing(false);
            }}
          >
            <input
              autoFocus
              value={draft}
              inputMode={f.kind === "money" || f.kind === "number" ? "decimal" : "text"}
              placeholder={f.kind === "date" ? "YYYY-MM-DD" : f.kind === "month" ? "YYYY-MM" : ""}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button className="btn btn-amber btn-s" type="submit">
              {t("btn.save")}
            </button>
            <button className="btn btn-ghost btn-s" type="button" onClick={() => setEditing(false)}>
              {t("btn.cancel")}
            </button>
          </form>
        ) : (
          <div className="field-value num">{show(f, lang) || <span className="field-missing">{t("field.missing")}</span>}</div>
        )}
      </div>
      {!editing ? (
        <div className="field-side">
          <span className="field-chip">
            {state === "fixed" ? t("field.corrected") : state === "ok" ? t("field.ok") : t("field.check")}
            {state !== "fixed" ? <span className="field-conf num"> {Math.round(f.confidence * 100)}%</span> : null}
          </span>
          {state === "check" || state === "fixed" ? (
            <button className="btn btn-ghost btn-s" onClick={() => setEditing(true)}>
              {t("btn.fix")}
            </button>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

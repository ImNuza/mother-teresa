"use client";
import { money } from "@mt/pay-rules";
import { RULES } from "@mt/pay-rules";
import { useEffect, useState, type ReactNode } from "react";
import { t, type Lang, type UiKey } from "@/lib/i18n";
import { useStore } from "@/lib/store";

export function useT() {
  const { lang } = useStore();
  return { lang, t: (key: UiKey, values?: Record<string, string | number>) => t(lang, key, resolve(lang, values)) };
}

// A value written as "@doc.ipa" is itself a UI key (so it follows the language too).
export function resolve(lang: Lang, values?: Record<string, string | number>) {
  if (!values) return values;
  const out: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(values)) out[k] = typeof v === "string" && v.startsWith("@") ? t(lang, v.slice(1) as UiKey) : v;
  return out;
}

// Money with a small currency mark and large tabular digits.
export function Money({ value, size = "l", sign = false }: { value: number; size?: "xl" | "l" | "m"; sign?: boolean }) {
  const s = money(Math.abs(value));
  const neg = value < 0;
  return (
    <span className={`money money-${size}`}>
      {sign && neg ? <span className="money-sign">-</span> : null}
      <span className="money-cur">S$</span>
      {s.replace("S$", "")}
    </span>
  );
}

export function NativeCheck() {
  const { lang, t } = useT();
  if (lang === "en") return null;
  return <span className="native-check">{t("lang.check")}</span>;
}

export function Sheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const { t } = useT();
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog">
        <div className="sheet-grip" />
        {children}
        <button className="btn btn-ghost sheet-close" onClick={onClose}>
          {t("btn.close")}
        </button>
      </div>
    </div>
  );
}

export function RuleSheet({ ruleId, formula, label, onClose }: { ruleId: string | null; formula?: string; label?: string; onClose: () => void }) {
  const { t } = useT();
  const rule = ruleId ? RULES[ruleId] : undefined;
  return (
    <Sheet open={!!ruleId} onClose={onClose}>
      {rule ? (
        <div className="rule">
          {label ? <p className="rule-line">{label}</p> : null}
          <h3>{rule.title}</h3>
          {!rule.verified ? <p className="rule-unverified">{t("rule.check")}</p> : null}
          <p className="rule-plain">{rule.plain}</p>
          {formula ? <p className="rule-formula num">{formula}</p> : null}
          <p className="rule-source">
            {t("rule.source")}: {rule.source}.{" "}
            <a href={rule.url} target="_blank" rel="noreferrer">
              {rule.url.replace(/^https?:\/\/(www\.)?/, "").split("/")[0]}
            </a>
          </p>
        </div>
      ) : null}
    </Sheet>
  );
}

export function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

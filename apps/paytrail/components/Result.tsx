"use client";
import Link from "next/link";
import { money } from "@mt/pay-rules";
import { useEffect, useMemo, useState } from "react";
import { computeAll, type Computed } from "@/lib/compute";
import { LANGS, sentenceText } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { Money, NativeCheck, useT } from "./bits";

export function useComputed(): Computed | null {
  const s = useStore();
  return useMemo(() => {
    try {
      return computeAll(s);
    } catch (e) {
      // A value the rules engine cannot use (for example a bad date) must not break the app.
      console.warn("PayTrail: cannot compute yet", e);
      return null;
    }
  }, [s]);
}

export function Verdict({ c }: { c: Computed }) {
  const { t } = useT();
  const r = c.result;
  const owedRange = r.flaggedDeductions > 0 && r.differenceIfFlaggedAllowed !== r.difference && r.difference > 1;
  return (
    <div className={`verdict verdict-${r.verdict}`}>
      <div className="verdict-title">{t(`verdict.${r.verdict}`)}</div>
      {r.verdict === "underpaid" || (r.verdict === "needs_check" && r.difference > 1) ? (
        <>
          <Money value={r.difference} size="xl" />
          {owedRange ? (
            <div className="verdict-range">
              {t("payday.owedRange", { low: money(Math.max(0, r.differenceIfFlaggedAllowed)), high: money(r.difference) })}
            </div>
          ) : null}
        </>
      ) : null}
      <div className="trio">
        <div>
          <div className="trio-label">{t("payday.required")}</div>
          <Money value={r.requiredNet} size="m" />
        </div>
        <div>
          <div className="trio-label">{t("payday.paid")}</div>
          <Money value={r.paid} size="m" />
        </div>
        <div>
          <div className="trio-label">{t("payday.diff")}</div>
          <Money value={r.difference} size="m" sign />
        </div>
      </div>
      {r.latePayment.salaryDaysLate && r.latePayment.salaryDaysLate > 0 ? (
        <div className="late">{t("payday.late", { days: r.latePayment.salaryDaysLate })}</div>
      ) : null}
    </div>
  );
}

function pickVoice(code: string): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  return window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith(code)) ?? null;
}

export function Explanation({ c }: { c: Computed }) {
  const { lang, t } = useT();
  const lines = c.sentences.map((s) => sentenceText(lang, s));
  const code = LANGS.find((l) => l.id === lang)!.speech;
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null | undefined>(undefined);
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => {
    if (!("speechSynthesis" in window)) return setVoice(null);
    const update = () => setVoice(pickVoice(code));
    update();
    window.speechSynthesis.addEventListener("voiceschanged", update);
    const timer = setTimeout(update, 600);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", update);
      clearTimeout(timer);
      window.speechSynthesis.cancel();
      setSpeaking(false);
    };
  }, [code]);
  const play = () => {
    if (!voice) return;
    const ss = window.speechSynthesis;
    if (speaking) {
      ss.cancel();
      setSpeaking(false);
      return;
    }
    const u = new SpeechSynthesisUtterance(lines.join(" ").replace(/S\$/g, "S$ "));
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = 0.9;
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    setSpeaking(true);
    ss.speak(u);
  };
  return (
    <div className="explain">
      <div className="explain-head">
        {voice ? (
          <button className={`btn btn-amber listen ${speaking ? "is-on" : ""}`} onClick={play}>
            <span className="listen-icon" />
            {speaking ? t("btn.stop") : t("btn.listen")}
          </button>
        ) : voice === null ? (
          <p className="no-audio">{t("audio.none")}</p>
        ) : null}
        <NativeCheck />
      </div>
      <ol className="explain-lines">
        {lines.map((l, i) => (
          <li key={i} className={c.sentences[i]!.key.startsWith("needs_check") ? "is-warn" : ""}>
            {l}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function ResultMessage() {
  const c = useComputed();
  const { t } = useT();
  if (!c) return null;
  return (
    <div className="result-msg">
      <Verdict c={c} />
      <Explanation c={c} />
      <div className="result-actions">
        <Link className="btn btn-ghost" href="/payday">
          {t("payday.lines")}
        </Link>
        {c.result.difference > 1 ? (
          <Link className="btn btn-amber" href="/claim">
            {t("btn.claim")}
          </Link>
        ) : null}
      </div>
    </div>
  );
}

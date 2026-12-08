"use client";
import Link from "next/link";
import type { DocType } from "@mt/schemas";
import { useEffect, useRef, useState } from "react";
import { nextNeeded, sendPhoto, sendSampleSet, useLogForHours } from "@/lib/flow";
import { DOC_ORDER, SAMPLE_SETS, sampleImageUrl, type SampleSetId } from "@/lib/samples";
import { useStore, type Msg } from "@/lib/store";
import { Sheet, useT } from "./bits";
import { PayCardSummary } from "./PayCardView";
import { ReadingCard } from "./ReadingCard";
import { ResultMessage } from "./Result";

function Bubble({ m }: { m: Msg }) {
  const { t } = useT();
  if (m.from === "me") {
    return (
      <div className="msg me">
        <div className="photo-msg">
          {m.thumb ? <img src={m.thumb} alt="" /> : <div className="photo-none" />}
          <span className="photo-tag">
            {t(`doc.${m.docType}`)}
            {m.sample ? <em>{t("btn.samples")}</em> : null}
          </span>
        </div>
      </div>
    );
  }
  switch (m.kind) {
    case "text":
      return (
        <div className={`msg bot ${m.tone ? `tone-${m.tone}` : ""}`}>
          <p>{t(m.key, m.values)}</p>
        </div>
      );
    case "plain":
      return (
        <div className={`msg bot ${m.tone ? `tone-${m.tone}` : ""}`}>
          <p>{m.text}</p>
        </div>
      );
    case "reading":
      return (
        <div className="msg bot wide">
          <ReadingCard docType={m.docType} compact />
        </div>
      );
    case "paycard":
      return (
        <div className="msg bot wide">
          <PayCardSummary />
        </div>
      );
    case "result":
      return (
        <div className="msg bot wide result">
          <ResultMessage />
        </div>
      );
  }
}

export function Chat() {
  const s = useStore();
  const { t } = useT();
  const end = useRef<HTMLDivElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const [drawer, setDrawer] = useState(false);
  const busy = Object.values(s.docs).some((d) => d?.status === "reading");
  const suggested = nextNeeded(s) ?? "payslip";
  const [chosen, setChosen] = useState<DocType | null>(null);
  const docType = chosen ?? suggested;

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [s.messages.length, busy]);

  const onFile = (f: File | undefined) => {
    if (!f) return;
    void sendPhoto({ docType, file: f });
    setChosen(null);
  };

  return (
    <div className="chat">
      <div className="chat-scroll">
        <div className="staff-corner">
          <span>{t("nav.forStaff")}</span>
          <Link href="/desk">{t("nav.desk")}</Link>
          <Link href="/project">{t("nav.project")}</Link>
          <Link href="/evidence">{t("nav.evidence")}</Link>
        </div>
        <div className="chat-day">{t("local.only")}</div>
        {s.messages.map((m) => (
          <Bubble key={m.id} m={m} />
        ))}
        {busy ? (
          <div className="msg bot typing">
            <span className="dots">
              <i />
              <i />
              <i />
            </span>
            <span>{t("chat.reading")}</span>
          </div>
        ) : null}
        <div ref={end} />
      </div>

      <div className="composer">
        <div className="composer-type">
          <span>{t("chat.thisPhotoIs")}</span>
          <div className="chips">
            {DOC_ORDER.map((d) => (
              <button key={d} className={`chip ${d === docType ? "is-on" : ""} ${s.docs[d]?.status === "read" ? "is-done" : ""}`} onClick={() => setChosen(d)}>
                {t(`doc.${d}`)}
              </button>
            ))}
          </div>
        </div>
        <div className="composer-row">
          <button className="btn btn-amber btn-camera" onClick={() => camera.current?.click()} disabled={busy}>
            <span className="cam-icon" />
            {t("btn.photo")}
          </button>
          <button className="btn btn-ghost" onClick={() => upload.current?.click()} disabled={busy}>
            {t("btn.upload")}
          </button>
          <button className="btn btn-sample" onClick={() => setDrawer(true)} disabled={busy}>
            {t("btn.samples")}
          </button>
        </div>
        {docType === "timecard" && !s.docs.timecard ? (
          <button className="link-btn" onClick={useLogForHours}>
            {t("btn.useLog")}
          </button>
        ) : null}
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (onFile(e.target.files?.[0]), (e.target.value = ""))} />
        <input ref={upload} type="file" accept="image/png,image/jpeg,image/*" hidden onChange={(e) => (onFile(e.target.files?.[0]), (e.target.value = ""))} />
      </div>

      <Sheet open={drawer} onClose={() => setDrawer(false)}>
        <SampleDrawer
          onPick={(set, d) => {
            setDrawer(false);
            if (d) void sendPhoto({ docType: d, sample: set });
            else void sendSampleSet(set);
          }}
        />
      </Sheet>
    </div>
  );
}

function SampleDrawer({ onPick }: { onPick: (set: SampleSetId, doc?: DocType) => void }) {
  const { t } = useT();
  return (
    <div className="drawer">
      <h3>{t("btn.samples")}</h3>
      <p className="hint">Sample data. Every person and firm is fictional.</p>
      {SAMPLE_SETS.map((set) => (
        <div key={set.id} className="sample-set">
          <div className="sample-head">
            <div>
              <b>{set.name}</b>
              <div className="hint">{set.note}</div>
            </div>
            <button className="btn btn-amber btn-s" onClick={() => onPick(set.id)}>
              {t("btn.sendAll")}
            </button>
          </div>
          <div className="sample-docs">
            {DOC_ORDER.map((d) => (
              <button key={d} onClick={() => onPick(set.id, d)}>
                <img src={sampleImageUrl(set.id, d)} alt="" loading="lazy" />
                <span>{t(`doc.${d}`)}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

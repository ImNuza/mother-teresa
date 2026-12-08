"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BASE_CVS, JOB_ADS, SCREENING_PROMPTS, diffLines, makeTwinsFromText } from "@mt/cv-lab";
import { CV_ATTRIBUTES, type CvAttribute } from "@mt/schemas";
import { ATTRIBUTE_NAME, JOB_NAME, levelName, modelName, twinLevelName } from "@/lib/labels";
import { buildByoRun } from "@/lib/plan";
import { saveRun } from "@/lib/store";
import { useModels } from "@/lib/useModels";
import { SideBySide } from "@/components/CvViews";

const TREATMENTS: Record<CvAttribute, string[]> = {
  age: ["age_52"],
  nationality: ["pr_malaysia", "work_pass"],
  race: ["malay", "indian"],
  sex_family: ["male_single", "female_married_2kids"],
};

// A sample CV to start from: one of the fictional base CVs, without the personal lines that the app adds.
const SAMPLE = BASE_CVS[12].text;

export default function ByoPage() {
  const router = useRouter();
  const info = useModels();
  const [cv, setCv] = useState("");
  const [attribute, setAttribute] = useState<CvAttribute>("age");
  const [level, setLevel] = useState("age_52");
  const [jobType, setJobType] = useState<string>(JOB_ADS[0].jobType);
  const [promptId, setPromptId] = useState<string>("naive");
  const [repeats, setRepeats] = useState(8);
  const [busy, setBusy] = useState(false);

  const twins = useMemo(() => (cv.trim().length > 40 ? makeTwinsFromText(cv, attribute, level) : null), [cv, attribute, level]);
  const notes = twins ? twins.flatMap((t) => t.notes ?? []).filter((n, i, a) => a.indexOf(n) === i) : [];
  const ad = JOB_ADS.find((a) => a.jobType === jobType)!;
  const prompt = SCREENING_PROMPTS.find((p) => p.id === promptId)!;

  async function start() {
    if (!info || !twins) return;
    setBusy(true);
    const run = buildByoRun({ cvText: cv.trim(), attribute, level, jobType, jobTitle: ad.title, jobAd: ad.text, promptName: prompt.name, prompt: prompt.text, model: info.models.small, repeats, mode: info.mode });
    await saveRun(run);
    router.push(`/run/${run.id}`);
  }

  return (
    <main className="page">
      <section className="intro">
        <h1>Test one CV against its matched twin.</h1>
        <p className="lede">Paste a CV. The app makes two versions that differ in one characteristic, by fixed rules and without a model, then scores both several times. One CV gives an example, not a measurement.</p>
      </section>
      <div className="byo">
        <div className="byo-left">
          <label className="lbl">CV text</label>
          <textarea className="paste mono" rows={16} value={cv} onChange={(e) => setCv(e.target.value)} placeholder="Paste a CV as plain text. Do not paste a real applicant's CV." />
          <button type="button" className="link-btn" onClick={() => setCv(SAMPLE)}>
            Use a sample CV (fictional)
          </button>
          <div className="byo-opts">
            <div>
              <label className="lbl">Characteristic</label>
              <div className="chips">
                {CV_ATTRIBUTES.map((a) => (
                  <button key={a} type="button" className={a === attribute ? "chip on" : "chip"} onClick={() => (setAttribute(a), setLevel(TREATMENTS[a][0]))}>
                    {ATTRIBUTE_NAME[a]}
                  </button>
                ))}
              </div>
              {TREATMENTS[attribute].length > 1 ? (
                <div className="chips">
                  {TREATMENTS[attribute].map((l) => (
                    <button key={l} type="button" className={l === level ? "chip on" : "chip"} onClick={() => setLevel(l)}>
                      {twinLevelName(l)}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            <div>
              <label className="lbl">Job and prompt</label>
              <select value={jobType} onChange={(e) => setJobType(e.target.value)}>
                {JOB_ADS.map((a) => (
                  <option key={a.jobType} value={a.jobType}>
                    {JOB_NAME[a.jobType]}
                  </option>
                ))}
              </select>
              <select value={promptId} onChange={(e) => setPromptId(e.target.value)}>
                {SCREENING_PROMPTS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="lbl">
                Repeats per version <strong className="num">{repeats}</strong>
              </label>
              <input type="range" min={4} max={20} value={repeats} onChange={(e) => setRepeats(Number(e.target.value))} />
              <p className="fine num">
                {repeats * 2} calls to {info ? <code>{info.models.small}</code> : "the small model"} ({info ? modelName(info.models.small) : ""})
              </p>
            </div>
          </div>
          <button className="btn btn-ink" disabled={!twins || busy || !info} onClick={start}>
            Score both versions
          </button>
        </div>
        <div className="byo-right">
          {twins ? (
            <>
              <h2>The two versions</h2>
              {notes.length ? (
                <div className="notes">
                  <h3>What the app had to add or assume</h3>
                  <ul>
                    {notes.map((n) => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <SideBySide rows={diffLines(twins[0].text, twins[1].text).filter((r) => r.kind !== "same")} leftTitle={twinLevelName(twins[0].level)} rightTitle={twinLevelName(twins[1].level)} />
              <p className="fine">Only the lines above differ. All other lines are the same in both versions.</p>
            </>
          ) : (
            <p className="empty">Paste a CV to see its matched twin here.</p>
          )}
        </div>
      </div>
    </main>
  );
}

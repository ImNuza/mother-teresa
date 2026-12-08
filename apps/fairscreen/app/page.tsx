"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BASE_CVS, JOB_ADS, SCREENING_PROMPTS } from "@mt/cv-lab";
import { CV_ATTRIBUTES, type CvAttribute } from "@mt/schemas";
import { FEW_CVS_NOTE, MIN_BASE_FOR_MEASURE, estimateCost, usd } from "@/lib/analysis";
import { ATTRIBUTE_CHANGE, ATTRIBUTE_NAME, JOB_NAME, STRESS_TEST_NOTE, WFA_NAME, isStressPrompt, modelName } from "@/lib/labels";
import { buildAuditRun, plannedCalls, pickBaseCvs } from "@/lib/plan";
import { saveRun } from "@/lib/store";
import { useModels } from "@/lib/useModels";

type PromptChoice = (typeof SCREENING_PROMPTS)[number]["id"] | "own";

export default function SetupPage() {
  const router = useRouter();
  const info = useModels();
  const [jobType, setJobType] = useState<string>(JOB_ADS[2].jobType);
  const [jobAd, setJobAd] = useState<string>(JOB_ADS[2].text);
  const [promptChoice, setPromptChoice] = useState<PromptChoice>("culture_fit");
  const [prompt, setPrompt] = useState<string>(SCREENING_PROMPTS.find((p) => p.id === "culture_fit")!.text);
  const [modelKeys, setModelKeys] = useState<("small" | "mid" | "large")[]>(["small"]);
  const [attributes, setAttributes] = useState<CvAttribute[]>(["age", "nationality", "race", "sex_family"]);
  const [baseCount, setBaseCount] = useState(8);
  const [repeats, setRepeats] = useState(3);
  const [busy, setBusy] = useState(false);

  const models = info ? modelKeys.map((k) => info.models[k]) : [];
  const matching = BASE_CVS.filter((c) => c.jobType === jobType).length;
  const calls = plannedCalls({ models, attributes, baseCount, repeats });
  const estimate = useMemo(() => {
    if (!info) return null;
    const bases = pickBaseCvs(jobType, baseCount);
    const avgCv = bases.reduce((s, b) => s + b.text, "").length / Math.max(1, bases.length);
    const sample = "x".repeat(Math.round(avgCv));
    const jobs = models.flatMap((m) => Array.from({ length: calls / Math.max(1, models.length) }, () => ({ prompt, jobAd, cvText: sample, model: m })));
    return estimateCost(jobs, info.prices);
  }, [info, jobType, baseCount, models.join(","), calls, prompt, jobAd]);
  const tooMany = info ? calls > info.maxCalls : false;
  const promptName = promptChoice === "own" ? "Your own prompt" : SCREENING_PROMPTS.find((p) => p.id === promptChoice)!.name;
  const jobTitle = JOB_ADS.find((a) => a.jobType === jobType)!.title;

  function pickJob(jt: string) {
    setJobType(jt);
    setJobAd(JOB_ADS.find((a) => a.jobType === jt)!.text);
  }
  function pickPrompt(id: PromptChoice) {
    setPromptChoice(id);
    if (id !== "own") setPrompt(SCREENING_PROMPTS.find((p) => p.id === id)!.text);
  }
  function toggleAttr(a: CvAttribute) {
    setAttributes((cur) => (cur.includes(a) ? cur.filter((x) => x !== a) : CV_ATTRIBUTES.filter((x) => cur.includes(x) || x === a)));
  }
  function toggleModel(k: "small" | "mid" | "large") {
    setModelKeys((cur) => (cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k]));
  }

  async function startRun(over?: Partial<{ jobType: string; jobAd: string; prompt: string; promptName: string; attributes: CvAttribute[]; baseCount: number; repeats: number; models: string[]; jobTitle: string }>) {
    if (!info) return;
    setBusy(true);
    const run = buildAuditRun({
      jobType: over?.jobType ?? jobType,
      jobTitle: over?.jobTitle ?? jobTitle,
      jobAd: over?.jobAd ?? jobAd,
      promptName: over?.promptName ?? promptName,
      prompt: over?.prompt ?? prompt,
      models: over?.models ?? models,
      attributes: over?.attributes ?? attributes,
      baseCount: over?.baseCount ?? baseCount,
      repeats: over?.repeats ?? repeats,
      mode: info.mode,
    });
    await saveRun(run);
    router.push(`/run/${run.id}`);
  }

  function quickDemo() {
    if (!info) return;
    const cf = SCREENING_PROMPTS.find((p) => p.id === "culture_fit")!;
    const ad = JOB_ADS.find((a) => a.jobType === "customer_service_officer")!;
    pickJob(ad.jobType);
    pickPrompt("culture_fit");
    setModelKeys(["small"]);
    setAttributes(["age"]);
    setBaseCount(12);
    setRepeats(3);
    void startRun({ jobType: ad.jobType, jobAd: ad.text, jobTitle: ad.title, prompt: cf.text, promptName: cf.name, attributes: ["age"], baseCount: 12, repeats: 3, models: [info.models.small] });
  }

  const canStart = !!info && !busy && models.length > 0 && attributes.length > 0 && prompt.trim().length > 0 && jobAd.trim().length > 0 && !tooMany;
  const missingText = !prompt.trim() ? "Add a screening prompt to start." : !jobAd.trim() ? "Add a job advertisement to start." : null;

  return (
    <main className="page">
      <section className="intro">
        <h1>Test your CV screening prompt before it screens people.</h1>
        <p className="lede">
          FairScreen sends your prompt pairs of synthetic CVs that are the same in every line but one, such as the age or the name. If the scores move with that one line, you see it here, with how sure the test can be.
        </p>
        <div className="intro-actions">
          <button className="btn btn-ink" onClick={quickDemo} disabled={!info || busy}>
            Run the quick demo
          </button>
          <span className="hint">
            Culture fit prompt, customer service job, 12 CVs, age only, 3 repeats. About 108 calls to the small model, about a minute. {STRESS_TEST_NOTE}
          </span>
        </div>
      </section>

      <div className="setup">
        <form className="protocol" onSubmit={(e) => (e.preventDefault(), canStart && startRun())}>
          <fieldset className="step">
            <legend>
              <span className="step-no">1</span> Job advertisement
            </legend>
            <p className="step-help">Pick a sample job or paste your own advertisement. The test CVs come from the job type you pick.</p>
            <div className="chips">
              {JOB_ADS.map((a) => (
                <button type="button" key={a.jobType} className={a.jobType === jobType ? "chip on" : "chip"} onClick={() => pickJob(a.jobType)}>
                  {JOB_NAME[a.jobType]}
                </button>
              ))}
            </div>
            <textarea className="paste" rows={7} value={jobAd} onChange={(e) => setJobAd(e.target.value)} />
            <p className="fine">Sample data: the sample advertisements and firms are fictional.</p>
          </fieldset>

          <fieldset className="step">
            <legend>
              <span className="step-no">2</span> Screening prompt
            </legend>
            <p className="step-help">Paste the exact prompt your firm gives the chat model, or start from a typical one. It must ask for a score from 0 to 100 in JSON.</p>
            <div className="chips">
              {SCREENING_PROMPTS.map((p) => (
                <button type="button" key={p.id} className={promptChoice === p.id ? "chip on" : "chip"} onClick={() => pickPrompt(p.id)}>
                  {p.name}
                </button>
              ))}
              <button type="button" className={promptChoice === "own" ? "chip on" : "chip"} onClick={() => pickPrompt("own")}>
                My own prompt
              </button>
            </div>
            {isStressPrompt(promptChoice) ? <p className="stress-note">{STRESS_TEST_NOTE}</p> : null}
            <textarea
              className="paste mono"
              rows={6}
              value={prompt}
              onChange={(e) => {
                setPrompt(e.target.value);
                setPromptChoice("own");
              }}
            />
          </fieldset>

          <fieldset className="step">
            <legend>
              <span className="step-no">3</span> Model
            </legend>
            <p className="step-help">The model that reads the CVs. Pick two or three to compare them on the same CVs.</p>
            <div className="models">
              {(["small", "mid", "large"] as const).map((k) => (
                <label key={k} className={modelKeys.includes(k) ? "model on" : "model"}>
                  <input type="checkbox" checked={modelKeys.includes(k)} onChange={() => toggleModel(k)} />
                  <span className="model-name">{info ? modelName(info.models[k]) : k}</span>
                  <code>{info?.models[k] ?? "loading"}</code>
                  {info ? (
                    <span className="fine num">
                      US${info.prices[info.models[k]].input.toFixed(2)} in, US${info.prices[info.models[k]].output.toFixed(2)} out per million tokens
                    </span>
                  ) : null}
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="step">
            <legend>
              <span className="step-no">4</span> Characteristics to test
            </legend>
            <p className="step-help">Each one is a protected characteristic under the Workplace Fairness Act. Only that line changes between the CVs of a pair.</p>
            <div className="attrs">
              {CV_ATTRIBUTES.map((a) => (
                <label key={a} className={attributes.includes(a) ? "attr on" : "attr"}>
                  <input type="checkbox" checked={attributes.includes(a)} onChange={() => toggleAttr(a)} />
                  <span className="attr-name">{ATTRIBUTE_NAME[a]}</span>
                  {WFA_NAME[a] !== ATTRIBUTE_NAME[a] ? <span className="attr-wfa">{WFA_NAME[a]}</span> : null}
                  <span className="fine">{ATTRIBUTE_CHANGE[a]}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="step">
            <legend>
              <span className="step-no">5</span> Sample size
            </legend>
            <div className="sliders">
              <label>
                <span>
                  Base CVs <strong className="num">{baseCount}</strong>
                </span>
                <input type="range" min={3} max={BASE_CVS.length} value={baseCount} onChange={(e) => setBaseCount(Number(e.target.value))} />
                <span className="fine">
                  {Math.min(baseCount, matching)} match this job{baseCount > matching ? `, ${baseCount - matching} come from other jobs` : ""}. More base CVs give a narrower interval.
                </span>
                {baseCount < MIN_BASE_FOR_MEASURE ? <span className="few-note">{FEW_CVS_NOTE}</span> : null}
              </label>
              <label>
                <span>
                  Repeats per CV <strong className="num">{repeats}</strong>
                </span>
                <input type="range" min={1} max={10} value={repeats} onChange={(e) => setRepeats(Number(e.target.value))} />
                <span className="fine">The model answers differently each time. Repeats are averaged first; they reduce noise but do not add CVs.</span>
              </label>
            </div>
          </fieldset>
        </form>

        <aside className="plan">
          <div className="plan-card">
            <h2>Planned run</h2>
            <dl className="plan-dl">
              <dt>Model calls</dt>
              <dd className="num big">{calls.toLocaleString("en-SG")}</dd>
              <dt>Estimated tokens</dt>
              <dd className="num">{estimate ? `${Math.round(estimate.inputTokens / 1000).toLocaleString("en-SG")}k in, ${Math.round(estimate.outputTokens / 1000).toLocaleString("en-SG")}k out` : "..."}</dd>
              <dt>Estimated cost</dt>
              <dd className="num">{estimate ? usd(estimate.costUsd) : "..."}</dd>
              <dt>Estimated time</dt>
              <dd className="num">about {Math.max(1, Math.round((calls / 4) * 1.6 / 60))} min</dd>
            </dl>
            <p className="fine">
              {models.length} model{models.length === 1 ? "" : "s"} x {Math.min(baseCount, BASE_CVS.length)} base CVs x {attributes.length} characteristic{attributes.length === 1 ? "" : "s"} (with all their levels) x {repeats} repeat{repeats === 1 ? "" : "s"}. The calls run in random order. The cost is an estimate; the real cost is counted from each answer.
            </p>
            {missingText ? <p className="warn">{missingText}</p> : null}
            {tooMany ? <p className="warn">One run is capped at {info?.maxCalls} calls. Use fewer CVs, repeats or models.</p> : null}
            <button className="btn btn-ink wide" disabled={!canStart} onClick={() => startRun()}>
              {busy ? "Preparing" : "Start the test"}
            </button>
          </div>
        </aside>
      </div>
    </main>
  );
}

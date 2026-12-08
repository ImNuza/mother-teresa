"use client";
import { MAX_MONTH_OVERTIME, money } from "@mt/pay-rules";
import { useState } from "react";
import { getPayCard, isRead, lastDay, todayIso, workMonth } from "@/lib/compute";
import { calendarMonth, shiftMonth, withQuickLog } from "@/lib/calendar";
import { logDay, setState, useStore, type DayKind, type DayLog } from "@/lib/store";
import { Sheet, useT } from "./bits";
import { ReadingCard } from "./ReadingCard";
import { fmtMonth } from "@/lib/i18n";

const mins = (hhmm?: string | null) => {
  if (!hhmm) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
// Hours at work minus a 1 hour break; past midnight when the end is before the start.
export function dayHours(start?: string | null, end?: string | null): number {
  const a = mins(start);
  const b = mins(end);
  if (a === null || b === null) return 0;
  const span = (b > a ? b - a : b + 1440 - a) / 60;
  return Math.max(0, span - 1);
}

interface Cell {
  day: number;
  date: string;
  type: DayKind | null;
  hours: number;
  ot: number;
  fromCard: boolean;
}

export function HoursView() {
  const s = useStore();
  const { lang, t } = useT();
  // The calendar month can differ from the month of the documents (workMonth), which the payday calculation uses.
  const month = calendarMonth(s);
  const docMonth = workMonth(s);
  const [editing, setEditing] = useState<string | null>(null);
  const card = s.docs.timecard;
  const cardMonth = card?.fields?.month?.value ? String(card.fields.month.value) : docMonth;
  const cardDays = isRead(card) && cardMonth === month ? (card!.days ?? []) : [];
  const n = lastDay(month);
  const cells: Cell[] = [];
  for (let d = 1; d <= n; d++) {
    const date = `${month}-${String(d).padStart(2, "0")}`;
    const log = s.log[date];
    if (log) {
      const h = log.type === "off" ? 0 : dayHours(log.start, log.end);
      cells.push({ day: d, date, type: log.type, hours: h, ot: Math.max(0, h - 8), fromCard: false });
      continue;
    }
    const cd = cardDays.find((x) => x.day === d);
    if (cd) {
      const worked = !!cd.timeIn && !!cd.timeOut;
      const h = worked ? dayHours(cd.timeIn, cd.timeOut) : 0;
      cells.push({ day: d, date, type: worked ? (cd.restDay ? "rest_day" : "work") : "off", hours: h, ot: cd.overtimeHours ?? Math.max(0, h - 8), fromCard: true });
    } else cells.push({ day: d, date, type: null, hours: 0, ot: 0, fromCard: false });
  }
  const ot = cells.reduce((a, c) => a + c.ot, 0);
  const worked = cells.filter((c) => c.type === "work" || c.type === "rest_day").length;
  const cardRest = isRead(card) && s.hoursSource === "card" && cardMonth === month ? card!.fields?.restDaysWorked?.value : null;
  const restWorked = Math.max(cells.filter((c) => c.type === "rest_day").length, typeof cardRest === "number" ? cardRest : 0);
  const pc = getPayCard(s);
  const firstDow = new Date(`${month}-01T00:00:00Z`).getUTCDay(); // 0 Sunday
  const lead = (firstDow + 6) % 7; // weeks start on Monday
  const today = todayIso();

  return (
    <section className="view hours">
      <QuickLog date={today} />

      <div className="hours-stats">
        <div>
          <div className="trio-label">{t("hours.daysMonth")}</div>
          <div className="num stat">{worked}</div>
        </div>
        <div className={ot > MAX_MONTH_OVERTIME ? "is-bad" : ot >= 60 ? "is-warn" : ""}>
          <div className="trio-label">{t("hours.otMonth")}</div>
          <div className="num stat">
            {Math.round(ot * 10) / 10}
            <span className="stat-of">/72</span>
          </div>
        </div>
        <div>
          <div className="trio-label">{t("hours.restWorked")}</div>
          <div className="num stat">{restWorked}</div>
          {pc && restWorked > 0 ? <div className="stat-sub num">{money(restWorked * 2 * pc.dailyBasicRate)}</div> : null}
        </div>
      </div>
      <div className="ot-bar">
        <span style={{ width: `${Math.min(100, (ot / MAX_MONTH_OVERTIME) * 100)}%` }} className={ot > MAX_MONTH_OVERTIME ? "is-bad" : ot >= 60 ? "is-warn" : ""} />
      </div>
      {ot > MAX_MONTH_OVERTIME ? <p className="warn-line">{t("hours.over72")}</p> : ot >= 60 ? <p className="warn-line soft">{t("hours.near72")}</p> : null}

      <div className="cal-head">
        <span className="cal-nav">
          <button className="cal-step" onClick={() => setState((x) => ({ ...x, calMonth: shiftMonth(month, -1) }))}>
            {"<"}
          </button>
          <span className="cal-month">{fmtMonth(lang, month)}</span>
          <button className="cal-step" onClick={() => setState((x) => ({ ...x, calMonth: shiftMonth(month, 1) }))}>
            {">"}
          </button>
        </span>
        {isRead(card) ? (
          <span className="cal-src">
            <button className={`chip ${s.hoursSource === "card" ? "is-on" : ""}`} onClick={() => setState((x) => ({ ...x, hoursSource: "card" }))}>
              {t("hours.fromCard")}
            </button>
            <button className={`chip ${s.hoursSource === "log" ? "is-on" : ""}`} onClick={() => setState((x) => ({ ...x, hoursSource: "log" }))}>
              {t("hours.myLog")}
            </button>
          </span>
        ) : null}
      </div>
      <div className="cal">
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
          <div key={i} className="cal-dow">
            {d}
          </div>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <div key={`x${i}`} />
        ))}
        {cells.map((c) => (
          <button key={c.date} className={`cal-day t-${c.type ?? "none"} ${c.fromCard ? "from-card" : ""} ${c.date === today ? "is-today" : ""}`} onClick={() => setEditing(c.date)}>
            <span className="cal-n">{c.day}</span>
            {c.type === "work" || c.type === "rest_day" ? <span className="cal-h num">{Math.round(c.hours * 10) / 10}</span> : null}
            {c.ot > 0 ? <span className="cal-ot num">+{Math.round(c.ot * 10) / 10}</span> : null}
          </button>
        ))}
      </div>
      <div className="cal-key">
        <span className="k k-work">{t("hours.work")}</span>
        <span className="k k-rest_day">{t("hours.rest")}</span>
        <span className="k k-off">{t("hours.off")}</span>
      </div>

      {card?.fields ? <ReadingCard docType="timecard" compact /> : null}

      <Sheet open={!!editing} onClose={() => setEditing(null)}>
        {editing ? <DayEditor date={editing} onDone={() => setEditing(null)} /> : null}
      </Sheet>
    </section>
  );
}

function DayEditor({ date, onDone, inline = false }: { date: string; onDone?: () => void; inline?: boolean }) {
  const s = useStore();
  const { t } = useT();
  const cur = s.log[date];
  const [start, setStart] = useState(cur?.start ?? "08:00");
  const [end, setEnd] = useState(cur?.end ?? "17:00");
  const [justSaved, setJustSaved] = useState(false);
  const set = (type: DayKind) => {
    const entry: DayLog = type === "off" ? { type } : { type, start, end };
    // The quick log moves the calendar to the month of the logged day, so the entry is visible.
    if (inline) setState((x) => withQuickLog(x, date, entry));
    else logDay(date, entry);
    setJustSaved(true);
    onDone?.();
  };
  const h = dayHours(start, end);
  return (
    <div className={`day-editor ${inline ? "inline" : ""}`}>
      <div className="day-date">
        {inline ? `${t("hours.today")}, ` : ""}
        {new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}
        {cur ? <span className={`day-saved t-${cur.type}`}>{cur.type === "work" ? t("hours.work") : cur.type === "rest_day" ? t("hours.rest") : t("hours.off")}</span> : null}
        {cur && (inline || justSaved) ? <span className="day-saved is-saved">{t("hours.saved")}</span> : null}
      </div>
      <div className="times">
        <label>
          <span>{t("hours.start")}</span>
          <input type="time" value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label>
          <span>{t("hours.end")}</span>
          <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
        </label>
        <div className="times-h num">
          {Math.round(h * 10) / 10}h{h > 8 ? <em> +{Math.round((h - 8) * 10) / 10}</em> : null}
        </div>
      </div>
      <div className="day-buttons">
        <button className="btn btn-amber" onClick={() => set("work")}>
          {t("hours.work")}
        </button>
        <button className="btn btn-rest" onClick={() => set("rest_day")}>
          {t("hours.rest")}
        </button>
        <button className="btn btn-ghost" onClick={() => set("off")}>
          {t("hours.off")}
        </button>
      </div>
    </div>
  );
}

function QuickLog({ date }: { date: string }) {
  return <DayEditor date={date} inline />;
}

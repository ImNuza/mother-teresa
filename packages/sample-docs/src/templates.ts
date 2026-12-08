// HTML templates for the four sample document types and the five photo styles. SAMPLE DATA ONLY.
import type { DocStyle, DocType } from "@mt/schemas";
import type { Worker, MonthTruth, Rng, PayslipTruth } from "./world.ts";
import { makeRng, daysInMonth, dow, pad } from "./world.ts";

export const HAND_FONTS = ["Bradley Hand", "Noteworthy", "Marker Felt"];

export interface RenderSpec {
  id: string;
  docType: DocType;
  style: DocStyle;
  ink: "typed" | "hand";
  layout: number;
  seed: number;
  worker: Worker;
  month?: MonthTruth;
  heavyBlur?: boolean;
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function fmtDate(isoDate: string, variant: number) {
  const [y, m, d] = isoDate.split("-").map(Number);
  switch (variant % 4) {
    case 0:
      return `${pad(d)}/${pad(m)}/${y}`;
    case 1:
      return `${d} ${MON[m - 1]} ${y}`;
    case 2:
      return `${pad(d)}-${pad(m)}-${y}`;
    default:
      return `${d} ${MONTH_FULL[m - 1]} ${y}`;
  }
}

export function money(n: number, prefix = "") {
  return prefix + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Value writer: typed text or a handwritten value with small random offset and rotation.
function makeWriter(rng: Rng, ink: "typed" | "hand") {
  const font = rng.pick(HAND_FONTS);
  const color = rng.pick(["#1b2f8a", "#1d2a5e", "#222", "#0d3d91"]);
  const base = font === "Marker Felt" ? 21 : font === "Chalkboard SE" ? 20 : 23;
  return (text: string | number, extraClass = "") => {
    const t = esc(String(text));
    if (ink === "typed") return `<span class="val ${extraClass}">${t}</span>`;
    const dx = rng.range(-3, 3).toFixed(1);
    const dy = rng.range(-3, 2).toFixed(1);
    const rot = rng.range(-3.5, 3.5).toFixed(1);
    const size = (base + rng.range(-1.5, 2)).toFixed(1);
    return `<span class="hw ${extraClass}" style="font-family:'${font}';color:${color};font-size:${size}px;transform:translate(${dx}px,${dy}px) rotate(${rot}deg)">${t}</span>`;
  };
}

const SAMPLE_MARK = `<div class="sample-mark">SAMPLE</div>`;

// ---------- IPA ----------
function ipaHtml(s: RenderSpec, rng: Rng) {
  const w = s.worker;
  const ipa = w.ipa;
  const v = makeWriter(rng, s.ink);
  const allowRows = ipa.allowances.length
    ? ipa.allowances.map((a) => `<tr><td class="ind">${esc(a.label)}</td><td class="num">${v(money(a.amount))}</td></tr>`).join("")
    : `<tr><td class="ind">Nil</td><td class="num">${v(money(0))}</td></tr>`;
  const otherRows = ipa.otherDeductions.length
    ? ipa.otherDeductions.map((a) => `<tr><td class="ind">${esc(a.label)}</td><td class="num">${v(money(a.amount))}</td></tr>`).join("")
    : `<tr><td class="ind">Nil</td><td class="num">${v(money(0))}</td></tr>`;
  return `
<div class="paper ipa" style="width:860px">
  ${SAMPLE_MARK}
  <div class="ipa-head">
    <div class="ipa-org">Work Pass Division (SAMPLE DOCUMENT)</div>
    <div class="ipa-sub">Fictional issuing office for training data. Not a government document.</div>
  </div>
  <div class="ipa-meta">
    <div>Our ref: <b>${ipa.refNo}</b></div>
    <div>Date: ${fmtDate(ipa.issueDate, 3)}</div>
    <div>Page 3 of 6</div>
  </div>
  <h2 class="ipa-title">IN-PRINCIPLE APPROVAL FOR WORK PERMIT (SAMPLE)</h2>
  <h3>Part B: Employment and salary details</h3>
  <table class="kv">
    <tr><td>Name of worker</td><td>${v(w.name.toUpperCase())}</td></tr>
    <tr><td>Worker reference</td><td>${esc(w.workerRef)}</td></tr>
    <tr><td>Nationality</td><td>${esc(w.nationality)}</td></tr>
    <tr><td>Name of employer</td><td>${v(w.employerName.toUpperCase())}</td></tr>
    <tr><td>Occupation</td><td>${v(w.occupation)}</td></tr>
  </table>
  <h3>Salary details (in Singapore dollars, S$)</h3>
  <table class="sal">
    <tr class="hd"><td>Item</td><td class="num">Amount (S$)</td></tr>
    <tr><td><b>(a) Basic monthly salary</b></td><td class="num">${v(money(ipa.basicMonthlySalary))}</td></tr>
    <tr><td><b>(b) Fixed monthly allowances</b></td><td></td></tr>
    ${allowRows}
    <tr><td class="ind">Total fixed monthly allowances</td><td class="num">${v(money(ipa.fixedMonthlyAllowances))}</td></tr>
    <tr class="tot"><td><b>(c) Fixed monthly salary (a) + (b)</b></td><td class="num">${v(money(ipa.fixedMonthlySalary))}</td></tr>
    <tr><td><b>(d) Monthly deductions</b></td><td></td></tr>
    <tr><td class="ind">Housing</td><td class="num">${v(money(ipa.housingDeduction))}</td></tr>
    <tr><td class="ind">Other deductions:</td><td></td></tr>
    ${otherRows}
    <tr><td class="ind">Total other deductions</td><td class="num">${v(money(ipa.otherMonthlyDeductions))}</td></tr>
  </table>
  <p class="small">Overtime pay is not included in the fixed monthly salary. Your employer must pay you at least the basic monthly salary and fixed monthly allowances stated above. This page is SAMPLE DATA made for testing a document reader.</p>
  <div class="ipa-foot">SAMPLE DOCUMENT. Work Pass Division (fictional).</div>
</div>`;
}

// ---------- Payslip ----------
function payslipHtml(s: RenderSpec, rng: Rng) {
  const w = s.worker;
  const p = s.month!.payslip as PayslipTruth;
  const v = makeWriter(rng, s.ink);
  const dv = rng.int(0, 3);
  const pay = p.lines.filter((l) => l.side === "payment" && l.group !== "overtime");
  const ded = p.lines.filter((l) => l.side === "deduction");
  const alw = p.lines.filter((l) => l.group === "allowance");
  const add = p.lines.filter((l) => l.group === "additional");
  const otLine = p.lines.find((l) => l.group === "overtime")!;
  const basicLine = p.lines.find((l) => l.group === "basic")!;
  const empId = `E${w.id.slice(1)}${rng.int(10, 99)}`;
  const period = `${fmtDate(p.salaryPeriodStart, dv)} to ${fmtDate(p.salaryPeriodEnd, dv)}`;
  const rate = p.overtimeHours > 0 ? money(Math.round((p.overtimePay / p.overtimeHours) * 100) / 100) : "0.00";
  const layout = s.layout % 3;
  if (layout === 0) {
    const rows = Math.max(pay.length, ded.length);
    let body = "";
    for (let i = 0; i < rows; i++) {
      const a = pay[i];
      const b = ded[i];
      body += `<tr><td>${a ? esc(a.label) : ""}</td><td class="num">${a ? v(money(a.amount)) : ""}</td><td>${b ? esc(b.label) : ""}</td><td class="num">${b ? v(money(b.amount)) : ""}</td></tr>`;
    }
    return `
<div class="paper ps psA" style="width:880px">
  ${SAMPLE_MARK}
  <div class="psA-head"><div class="co">${esc(p.employerName.toUpperCase())}</div><div class="co-sub">SAMPLE COMPANY. Fictional address, Singapore</div><div class="title">PAYSLIP</div></div>
  <table class="kv2">
    <tr><td>Employee name</td><td>${v(p.employeeName)}</td><td>Employee ID</td><td>${empId}</td></tr>
    <tr><td>Salary period</td><td colspan="3">${v(period)}</td></tr>
    <tr><td>Date of payment</td><td>${v(fmtDate(p.paymentDate, dv))}</td><td>Mode of payment</td><td>${s.month!.paidInCash ? "Cash" : "Bank transfer"}</td></tr>
  </table>
  <table class="grid">
    <tr class="hd"><td>Earnings</td><td class="num">S$</td><td>Deductions</td><td class="num">S$</td></tr>
    ${body}
    <tr class="sub"><td>Total allowances</td><td class="num">${v(money(p.allowancesTotal))}</td><td>Total deductions</td><td class="num">${v(money(p.deductionsTotal))}</td></tr>
    <tr class="sub"><td>Other additional payments</td><td class="num">${v(money(p.additionalPaymentsTotal))}</td><td></td><td></td></tr>
  </table>
  <table class="grid ot">
    <tr class="hd"><td colspan="4">Overtime</td></tr>
    <tr><td>Overtime period</td><td colspan="3">${v(period)}</td></tr>
    <tr><td>Overtime hours</td><td class="num">${v(p.overtimeHours)}</td><td>Overtime pay</td><td class="num">${v(money(p.overtimePay))}</td></tr>
  </table>
  <div class="net">NET PAY &nbsp; S$ ${v(money(p.netPay), "big")}</div>
  <div class="small">This is a SAMPLE payslip for testing. Employer and employee are fictional.</div>
</div>`;
  }
  if (layout === 1) {
    const li = (arr: typeof p.lines) =>
      arr.length ? arr.map((l) => `<tr><td class="ind">${esc(l.label)}</td><td class="num">${v(money(l.amount))}</td></tr>`).join("") : `<tr><td class="ind">None</td><td class="num">${v("-")}</td></tr>`;
    return `
<div class="paper ps psB" style="width:820px">
  ${SAMPLE_MARK}
  <div class="psB-head">${esc(p.employerName)}<br/><span>SALARY SLIP (SAMPLE)</span></div>
  <div class="psB-info">
    <div>Name: ${v(p.employeeName)}</div>
    <div>Period: ${v(period)}</div>
    <div>Paid on: ${v(fmtDate(p.paymentDate, dv))}</div>
  </div>
  <table class="list">
    <tr class="sec"><td>A. Basic salary</td><td class="num">${v(money(basicLine.amount))}</td></tr>
    <tr class="sec"><td>B. Allowances</td><td></td></tr>
    ${li(alw)}
    <tr class="subt"><td class="ind">Total allowances</td><td class="num">${v(money(p.allowancesTotal))}</td></tr>
    <tr class="sec"><td>C. Other additional payments</td><td></td></tr>
    ${li(add)}
    <tr class="subt"><td class="ind">Total additional payments</td><td class="num">${v(money(p.additionalPaymentsTotal))}</td></tr>
    <tr class="sec"><td>D. Overtime (${v(period)})</td><td></td></tr>
    <tr><td class="ind">Hours: ${v(p.overtimeHours)} &nbsp; Rate: ${rate}</td><td class="num">${v(money(otLine.amount))}</td></tr>
    <tr class="sec"><td>E. Deductions</td><td></td></tr>
    ${li(ded)}
    <tr class="subt"><td class="ind">Total deductions</td><td class="num">${v(money(p.deductionsTotal))}</td></tr>
    <tr class="tot"><td>Net salary (A+B+C+D-E)</td><td class="num">${v(money(p.netPay), "big")}</td></tr>
  </table>
  <div class="sign">Received by: ____________________ &nbsp; SAMPLE DOCUMENT</div>
</div>`;
  }
  // layout 2: receipt style
  const r = (label: string, amt: string) => `<div class="rr"><span>${label}</span><span>${amt}</span></div>`;
  return `
<div class="paper ps psC" style="width:600px">
  ${SAMPLE_MARK}
  <div class="c">${esc(p.employerName.toUpperCase())}</div>
  <div class="c">** PAY ADVICE (SAMPLE) **</div>
  <div class="dash"></div>
  ${r("EMPLOYEE", v(p.employeeName.toUpperCase()))}
  ${r("PERIOD", v(period))}
  ${r("PAY DATE", v(fmtDate(p.paymentDate, dv)))}
  <div class="dash"></div>
  ${pay.map((l) => r(esc(l.label.toUpperCase()), v(money(l.amount)))).join("")}
  ${r("TOTAL ALLOWANCES", v(money(p.allowancesTotal)))}
  ${r("TOTAL ADDITIONAL PAY", v(money(p.additionalPaymentsTotal)))}
  <div class="dash"></div>
  ${r("OT PERIOD", v(period))}
  ${r("OT HOURS", v(p.overtimeHours))}
  ${r("OT PAY", v(money(p.overtimePay)))}
  <div class="dash"></div>
  ${ded.map((l) => r("LESS " + esc(l.label.toUpperCase()), v(money(l.amount)))).join("") || r("LESS", v("0.00"))}
  ${r("TOTAL DEDUCT", v(money(p.deductionsTotal)))}
  <div class="dash"></div>
  ${r("<b>NETT PAY S$</b>", v(money(p.netPay), "big"))}
  <div class="dash"></div>
  <div class="c small">SAMPLE DATA. NOT A REAL PAYSLIP.</div>
</div>`;
}

// ---------- Time card ----------
function scribble(rng: Rng) {
  let d = `M 4 ${rng.int(10, 18)}`;
  for (let i = 0; i < 5; i++) d += ` q ${rng.int(4, 9)} ${rng.int(-12, 12)} ${rng.int(8, 14)} ${rng.int(-4, 4)}`;
  return `<svg width="80" height="26" viewBox="0 0 80 26"><path d="${d}" stroke="#223" stroke-width="1.6" fill="none"/></svg>`;
}

function timecardHtml(s: RenderSpec, rng: Rng) {
  const w = s.worker;
  const mt = s.month!;
  const [y, m] = mt.month.split("-").map(Number);
  const v = makeWriter(rng, s.ink);
  const sig = makeRng(s.seed + 5);
  const n = daysInMonth(y, m);
  let rows = "";
  for (let d = 1; d <= n; d++) {
    const day = mt.days[d - 1];
    const sun = dow(y, m, d) === 0;
    const worked = day.timeIn !== null;
    const offTxt = sun ? (s.ink === "hand" ? v("OFF") : "OFF") : s.ink === "hand" ? v("ABS") : "ABSENT";
    rows += `<tr class="${sun ? "sun" : ""}"><td>${d}</td><td>${DOW[dow(y, m, d)]}</td>
      <td>${worked ? v(day.timeIn!) : offTxt}</td><td>${worked ? v(day.timeOut!) : ""}</td>
      <td class="num">${worked ? v(day.overtimeHours === 0 ? (s.ink === "hand" ? "-" : "0") : String(day.overtimeHours)) : ""}</td>
      <td class="sg">${worked ? scribble(sig) : ""}</td></tr>`;
  }
  const typed = s.ink === "typed";
  return `
<div class="paper tc ${typed ? "tc-typed" : ""}" style="width:820px">
  ${SAMPLE_MARK}
  <div class="tc-head"><div><b>${esc(w.employerName.toUpperCase())}</b><br/>MONTHLY TIME CARD (SAMPLE)</div><div class="tc-no">Card No. ${w.id.slice(1)}${m}</div></div>
  <div class="tc-info"><div>Name: ${v(w.name)}</div><div>Month: ${v(`${MONTH_FULL[m - 1]} ${y}`)}</div></div>
  <table class="tcg">
    <tr class="hd"><td>Date</td><td>Day</td><td>Time in</td><td>Time out</td><td>OT hrs</td><td>Supervisor sign</td></tr>
    ${rows}
  </table>
  <div class="tc-tot">
    <div>Days worked: ${v(mt.daysWorked, "big")}</div>
    <div>Total OT hours: ${v(mt.totalOvertimeHours, "big")}</div>
    <div>Rest days worked: ${v(mt.restDaysWorked, "big")}</div>
  </div>
  <div class="tc-foot">Supervisor: ${scribble(sig)} &nbsp; Worker: ${scribble(sig)} &nbsp; <span class="small">SAMPLE DATA</span></div>
</div>`;
}

// ---------- Bank ----------
function bankHtml(s: RenderSpec, rng: Rng) {
  const b = s.month!.bank!;
  const [y, mo, d] = b.creditDate.split("-").map(Number);
  const short = b.bankName.split(" ")[0].toUpperCase();
  const dateTxt = rng.pick([`${pad(d)} ${MON[mo - 1]} ${y}`, `${pad(d)}/${pad(mo)}/${y}`, `${d} ${MON[mo - 1]}`]).replace(/^(\d+ \w+)$/, `$1 ${y}`);
  const hh = rng.int(9, 22);
  const mm = rng.int(0, 59);
  const amt = money(b.creditAmount);
  const monthName = MON[(Number(s.month!.month.slice(5)) + 11) % 12];
  if (s.ink === "hand") {
    // worker's notebook copy of the bank message
    const v = makeWriter(rng, "hand");
    return `
<div class="paper nb" style="width:760px">
  ${SAMPLE_MARK}
  <div class="nb-title">${v("Bank SMS copy (salary)")}</div>
  <div class="nb-line">${v(`${short} bank msg`)}</div>
  <div class="nb-line">Date: ${v(`${pad(d)}/${pad(mo)}/${y}`)}</div>
  <div class="nb-line">Amount: ${v(`SGD ${amt}`)}</div>
  <div class="nb-line">From: ${v(b.payerName)}</div>
  <div class="nb-line">A/C end: ${v(b.accountLast4)}</div>
  <div class="nb-line">${v(`for ${monthName} salary`)}</div>
  <div class="nb-line"></div><div class="nb-line"></div><div class="nb-line"></div>
  <div class="nb-line small">SAMPLE DATA</div>
</div>`;
  }
  const msg = rng.pick([
    `${short} (SAMPLE): SGD ${amt} was credited to your a/c ending ${b.accountLast4} on ${dateTxt} from ${b.payerName}. Ref: SALARY.`,
    `${short} SAMPLE ALERT: Incoming GIRO credit of SGD ${amt} to account xxxxxx${b.accountLast4} on ${dateTxt}. Payer: ${b.payerName}.`,
    `(SAMPLE) You have received SGD ${amt} in your ${short} account ending ${b.accountLast4} on ${dateTxt}. From: ${b.payerName}. Desc: SALARY ${monthName.toUpperCase()}`,
  ]);
  const other = rng.pick([
    `${short}: Your one-time code is ${rng.int(100000, 999999)}. Do not share it with anyone. (SAMPLE)`,
    `${short}: A card spend of SGD ${money(rng.int(300, 4000) / 100)} was made at MINIMART (SAMPLE) on your card ending ${rng.int(1000, 9999)}.`,
    `${short}: Remittance to Dhaka, Chennai, Yangon or Xiamen from SGD 3 fee. SAMPLE PROMO.`,
  ]);
  const layout = s.layout % 2;
  const status = `<div class="status"><span>${pad(hh)}:${pad(mm)}</span><span class="dots">4G <span class="bat"><i style="width:${rng.int(20, 90)}%"></i></span></span></div>`;
  if (layout === 0) {
    return `
<div class="phone">
  ${status}
  <div class="sms-head"><span class="back">&lt;</span><div class="avatar">${short[0]}</div><div class="sender">${short}</div></div>
  <div class="thread">
    <div class="stamp">Yesterday ${pad(rng.int(8, 20))}:${pad(rng.int(0, 59))}</div>
    <div class="bubble">${esc(other)}</div>
    <div class="stamp">${dateTxt}, ${pad(hh)}:${pad(Math.max(0, mm - rng.int(1, 30)))}</div>
    <div class="bubble main">${esc(msg)}</div>
  </div>
  <div class="composer">Text message</div>
</div>`;
  }
  return `
<div class="phone lock">
  ${status}
  <div class="lock-time">${pad(hh)}:${pad(mm)}</div>
  <div class="lock-date">${DOW[new Date(Date.UTC(y, mo - 1, d)).getUTCDay()]}day, ${d} ${MONTH_FULL[mo - 1]}</div>
  <div class="notif"><div class="n-app"><span class="n-ico">${short[0]}</span>${b.bankName} (sample app)<span class="n-t">now</span></div><div class="n-title">Money received</div><div class="n-body">${esc(msg)}</div></div>
  <div class="notif dim"><div class="n-app"><span class="n-ico">${short[0]}</span>${b.bankName} (sample app)<span class="n-t">1d ago</span></div><div class="n-body">${esc(other)}</div></div>
</div>`;
}

// ---------- Scene and styles ----------
const BASE_CSS = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:VW px;height:VH px;overflow:hidden}
body{font-family:Helvetica,Arial,sans-serif;color:#1a1a1a}
.scene{position:fixed;left:0;top:0;width:100vw;height:100vh;overflow:hidden;display:flex;align-items:center;justify-content:center}
.holder{position:relative;transform-origin:center center}
.paper{position:relative;background:#fbfaf5;padding:40px 44px;box-shadow:0 6px 24px rgba(0,0,0,.35);overflow:hidden}
.sample-mark{position:absolute;top:42%;left:50%;transform:translate(-50%,-50%) rotate(-28deg);font-size:150px;font-weight:900;color:rgba(200,30,30,.10);letter-spacing:18px;pointer-events:none;z-index:0;white-space:nowrap}
.paper>*:not(.sample-mark){position:relative;z-index:1}
.num{text-align:right;white-space:nowrap}
.small{font-size:13px;color:#555;margin-top:12px}
.hw{display:inline-block;line-height:1.05;white-space:nowrap}
.val{white-space:nowrap}
.big{font-weight:bold}
.hw.big{font-size:28px!important}
/* IPA */
.ipa{font-family:'Times New Roman',Times,serif;font-size:19px}
.ipa-head{border-bottom:3px double #333;padding-bottom:10px;margin-bottom:14px}
.ipa-org{font-size:26px;font-weight:bold;letter-spacing:.5px}
.ipa-sub{font-size:13px;color:#444}
.ipa-meta{display:flex;justify-content:space-between;font-size:16px;margin-bottom:14px}
.ipa-title{font-size:22px;text-align:center;margin:10px 0 14px;text-decoration:underline}
.ipa h3{font-size:19px;margin:14px 0 6px}
.ipa table{width:100%;border-collapse:collapse}
.ipa .kv td{padding:5px 8px;border:1px solid #888}
.ipa .kv td:first-child{width:38%;background:#f0eee6}
.ipa .sal td{padding:6px 10px;border:1px solid #888}
.ipa .sal .hd td{background:#e6e3d8;font-weight:bold}
.ipa .sal .tot td{background:#f3f0e4}
.ind{padding-left:34px!important}
.ipa-foot{margin-top:18px;border-top:1px solid #999;font-size:13px;padding-top:6px;color:#444}
/* Payslip A */
.psA{font-size:18px}
.psA-head{text-align:center;margin-bottom:16px}
.psA-head .co{font-size:24px;font-weight:bold}
.psA-head .co-sub{font-size:13px;color:#555}
.psA-head .title{margin-top:8px;font-size:22px;letter-spacing:6px;border:2px solid #222;display:inline-block;padding:2px 16px}
.kv2,.grid{width:100%;border-collapse:collapse;margin-bottom:14px}
.kv2 td{border:1px solid #999;padding:6px 8px}
.kv2 td:nth-child(odd){background:#eef1f5;width:18%;font-size:15px}
.grid td{border:1px solid #999;padding:6px 8px}
.grid .hd td{background:#2f3e57;color:#fff;font-weight:bold}
.grid .sub td{background:#f2f2f2;font-weight:bold}
.net{font-size:24px;text-align:right;border-top:3px solid #222;padding-top:10px}
/* Payslip B */
.psB{font-family:Georgia,serif;font-size:18px}
.psB-head{font-size:24px;font-weight:bold;border-bottom:2px solid #000;padding-bottom:6px;margin-bottom:10px}
.psB-head span{font-size:17px;font-weight:normal;letter-spacing:3px}
.psB-info div{margin:4px 0}
.psB .list{width:100%;border-collapse:collapse;margin-top:10px}
.psB .list td{padding:5px 6px;border-bottom:1px dotted #aaa}
.psB .sec td{font-weight:bold;padding-top:10px}
.psB .subt td{font-style:italic}
.psB .tot td{font-weight:bold;border-top:2px solid #000;border-bottom:3px double #000;font-size:20px}
.sign{margin-top:24px;font-size:15px}
/* Payslip C receipt */
.psC{font-family:'Courier New',Courier,monospace;font-size:19px;background:#fdfdf8;padding:30px 30px}
.psC .c{text-align:center;font-weight:bold}
.psC .dash{border-top:2px dashed #555;margin:8px 0}
.psC .rr{display:flex;justify-content:space-between;gap:16px;margin:3px 0}
/* Time card */
.tc{font-size:16px;background:#f6efd9;padding:26px 30px}
.tc-head{display:flex;justify-content:space-between;align-items:flex-start;font-size:17px;border-bottom:2px solid #333;padding-bottom:6px}
.tc-no{font-size:14px;border:1px solid #333;padding:2px 6px}
.tc-info{display:flex;gap:40px;margin:8px 0;font-size:17px;min-height:30px;align-items:center}
.tcg{width:100%;border-collapse:collapse}
.tcg td{border:1px solid #6b6250;height:27px;padding:0 6px;font-size:15px;vertical-align:middle}
.tcg td:nth-child(1),.tcg td:nth-child(2){width:52px;text-align:center;color:#333}
.tcg td:nth-child(3),.tcg td:nth-child(4){width:130px;text-align:center}
.tcg td:nth-child(5){width:90px;text-align:center}
.tcg .hd td{background:#e4d9b8;font-weight:bold;height:30px;text-align:center}
.tcg tr.sun td{background:#eadfc0}
.tcg .hw{font-size:19px!important}
.sg svg{display:block;margin:auto;opacity:.8}
.tc-typed .tcg td{font-family:'Courier New',monospace;font-size:16px}
.tc-tot{display:flex;justify-content:space-between;margin-top:12px;font-size:18px;font-weight:bold;padding-right:24px}
.tc-foot{margin-top:10px;display:flex;align-items:center;gap:6px;font-size:15px}
/* Notebook */
.nb{background:#fdfdf6;background-image:repeating-linear-gradient(#fdfdf6 0 47px,#9cb8d8 47px 48px);padding:30px 40px 30px 90px;font-size:20px;border-left:3px solid #e8a0a0}
.nb-line{height:48px;display:flex;align-items:flex-end;padding-bottom:6px}
.nb-title{height:60px;display:flex;align-items:center}
.nb .hw{font-size:30px!important}
/* Phone */
.phone{width:600px;height:1300px;background:#fff;border-radius:46px;border:14px solid #111;box-shadow:0 8px 30px rgba(0,0,0,.4);overflow:hidden;position:relative;font-family:-apple-system,'Helvetica Neue',Helvetica,sans-serif}
.status{display:flex;justify-content:space-between;padding:16px 30px 8px;font-weight:600;font-size:20px}
.bat{display:inline-block;width:34px;height:16px;border:2px solid #222;border-radius:4px;vertical-align:middle;padding:1px}
.bat i{display:block;height:100%;background:#222}
.sms-head{display:flex;flex-direction:column;align-items:center;padding:8px 0 14px;border-bottom:1px solid #ddd;position:relative;background:#f7f7f7}
.back{position:absolute;left:20px;top:24px;font-size:30px;color:#0a7aff}
.avatar{width:62px;height:62px;border-radius:50%;background:#9aa3ad;color:#fff;font-size:30px;display:flex;align-items:center;justify-content:center}
.sender{font-size:17px;margin-top:4px}
.thread{padding:20px 18px}
.stamp{text-align:center;color:#888;font-size:15px;margin:14px 0 8px}
.bubble{background:#e9e9eb;border-radius:22px;padding:14px 18px;font-size:21px;line-height:1.35;max-width:88%}
.composer{position:absolute;bottom:26px;left:20px;right:20px;border:1px solid #ccc;border-radius:22px;padding:10px 18px;color:#aaa;font-size:18px}
.lock{background:linear-gradient(160deg,#2b4f7a,#6b3f6e 60%,#1f2a44);color:#fff}
.lock .bat{border-color:#fff}.lock .bat i{background:#fff}
.lock-time{text-align:center;font-size:110px;font-weight:300;margin-top:40px}
.lock-date{text-align:center;font-size:24px;margin-bottom:40px}
.notif{margin:12px 16px;background:rgba(245,245,245,.92);color:#111;border-radius:24px;padding:16px 20px}
.notif.dim{opacity:.85}
.n-app{display:flex;align-items:center;gap:8px;font-size:16px;color:#555}
.n-ico{width:26px;height:26px;border-radius:7px;background:#c22;color:#fff;font-weight:bold;display:inline-flex;align-items:center;justify-content:center;font-size:15px}
.n-t{margin-left:auto}
.n-title{font-weight:700;font-size:21px;margin-top:6px}
.n-body{font-size:20px;line-height:1.35;margin-top:4px}
`;

const DESK = [
  "repeating-linear-gradient(88deg,#6e4a2b 0 4px,#7a5332 4px 11px,#694527 11px 14px,#80593a 14px 23px)",
  "repeating-linear-gradient(92deg,#8a6a4a 0 6px,#957452 6px 15px,#7f6143 15px 19px)",
  "linear-gradient(135deg,#9da3a8,#7d8388)",
  "repeating-linear-gradient(45deg,#3c5a6e 0 2px,#41627a 2px 6px)",
];

export function buildPage(s: RenderSpec): { html: string; width: number; height: number } {
  const rng = makeRng(s.seed);
  const isBank = s.docType === "bank" && s.ink === "typed";
  const width = isBank ? 680 : 1000;
  const height = 1400;
  const content =
    s.docType === "ipa" ? ipaHtml(s, rng) : s.docType === "payslip" ? payslipHtml(s, rng) : s.docType === "timecard" ? timecardHtml(s, rng) : bankHtml(s, rng);

  const fx = makeRng(s.seed + 99);
  let sceneBg = "linear-gradient(180deg,#d9d6cf,#cfcbc2)";
  let holderTransform = "";
  let holderFilter = "";
  let overlay = "";
  let fitMargin = 30;
  const noise = (op: number, blend = "multiply") =>
    `<svg style="position:absolute;inset:0;width:100%;height:100%;opacity:${op};mix-blend-mode:${blend};pointer-events:none"><filter id="nz"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="${fx.int(1, 999)}"/><feColorMatrix type="saturate" values="0"/></filter><rect width="100%" height="100%" filter="url(#nz)"/></svg>`;
  const svgDefs = `<svg width="0" height="0" style="position:absolute"><filter id="mb" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="${s.heavyBlur ? "9 3" : fx.range(1.8, 3).toFixed(2) + " " + fx.range(0.2, 0.6).toFixed(2)}"/></filter></svg>`;
  switch (s.style) {
    case "clean":
    case "handwriting": {
      sceneBg = isBank ? "#202124" : fx.pick(["linear-gradient(180deg,#d9d6cf,#cfcbc2)", "linear-gradient(180deg,#c9ccd1,#bfc3c9)"]);
      holderTransform = `rotate(${fx.range(-0.8, 0.8).toFixed(2)}deg)`;
      overlay = `<div style="position:absolute;inset:0;background:radial-gradient(ellipse at 50% 40%,rgba(255,255,255,0) 55%,rgba(0,0,0,.12));pointer-events:none"></div>`;
      fitMargin = isBank ? 20 : 26;
      break;
    }
    case "tilted": {
      sceneBg = fx.pick(DESK);
      const rot = (fx.chance(0.5) ? 1 : -1) * fx.range(4, 12);
      holderTransform = `perspective(1500px) rotateX(${fx.range(6, 16).toFixed(1)}deg) rotateY(${fx.range(-10, 10).toFixed(1)}deg) rotate(${rot.toFixed(1)}deg)`;
      overlay = `<div style="position:absolute;inset:0;background:linear-gradient(${fx.int(0, 359)}deg,rgba(255,240,210,.18),rgba(0,0,0,.25));pointer-events:none"></div>` + noise(0.07);
      fitMargin = 50;
      break;
    }
    case "blurred": {
      sceneBg = fx.pick(DESK);
      holderTransform = `rotate(${fx.range(-3, 3).toFixed(1)}deg)`;
      holderFilter = s.heavyBlur ? "url(#mb) blur(5px)" : `url(#mb) blur(${fx.range(0.6, 1.2).toFixed(2)}px)`;
      overlay = noise(0.08);
      fitMargin = 60;
      break;
    }
    case "lowlight": {
      sceneBg = fx.pick(DESK);
      holderTransform = `rotate(${fx.range(-4, 4).toFixed(1)}deg)`;
      holderFilter = `brightness(${fx.range(0.42, 0.55).toFixed(2)}) contrast(${fx.range(0.62, 0.75).toFixed(2)}) sepia(.25)`;
      overlay =
        `<div style="position:absolute;inset:0;background:linear-gradient(${fx.int(100, 160)}deg,rgba(0,0,0,.6),rgba(0,0,0,.05) 65%,rgba(0,0,0,.3));pointer-events:none"></div>` +
        `<div style="position:absolute;inset:0;background:rgba(40,25,0,.18);pointer-events:none"></div>` +
        noise(0.35, "overlay") +
        noise(0.12);
      fitMargin = 60;
      break;
    }
  }
  const css = BASE_CSS.replace(/VW ?px/g, `${width}px`).replace(/VH ?px/g, `${height}px`);
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>
${svgDefs}
<div class="scene" style="background:${sceneBg}">
  <div class="holder" id="holder" data-t="${holderTransform}" data-m="${fitMargin}" style="filter:${holderFilter || "none"}">${content}</div>
  ${overlay}
</div>
<script>
  window.__fit = function(){
    const h = document.getElementById('holder');
    const W = ${width}, H = ${height}, m = Number(h.dataset.m);
    h.style.transform = h.dataset.t || 'none';
    const r = h.getBoundingClientRect();
    const sc = Math.min((W - m) / r.width, (H - m) / r.height, 1.25);
    h.style.transform = 'scale(' + sc.toFixed(4) + ') ' + h.dataset.t;
  };
</script>
</body></html>`;
  return { html, width, height };
}

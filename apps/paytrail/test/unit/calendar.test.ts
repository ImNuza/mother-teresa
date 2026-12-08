import { describe, expect, it } from "vitest";
import { calendarMonth, shiftMonth, withQuickLog } from "../../lib/calendar.ts";
import { workMonth } from "../../lib/compute.ts";
import type { State } from "../../lib/store.ts";

const base = (): State => ({
  lang: "en",
  docs: {
    timecard: {
      docType: "timecard",
      status: "read",
      at: 0,
      fields: { month: { value: "2026-11", confidence: 1, passed: true, label: "Month", kind: "text", critical: false } },
    },
  },
  log: {},
  hoursSource: "card",
  stillEmployed: true,
  messages: [],
});

describe("Hours calendar month", () => {
  it("shifts across year ends", () => {
    expect(shiftMonth("2026-11", 1)).toBe("2026-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-03", -14)).toBe("2025-01");
  });
  it("shows the month of the documents until the worker picks another", () => {
    const s = base();
    expect(calendarMonth(s)).toBe("2026-11");
    expect(calendarMonth({ ...s, calMonth: "2026-10" })).toBe("2026-10");
    expect(calendarMonth({ ...s, calMonth: "bad" })).toBe("2026-11");
  });
  it("a quick log for today in another month moves the calendar there, and the payday month stays", () => {
    const s = withQuickLog(base(), "2026-12-08", { type: "work", start: "08:00", end: "19:00" });
    expect(s.log["2026-12-08"]).toEqual({ type: "work", start: "08:00", end: "19:00" });
    expect(calendarMonth(s)).toBe("2026-12");
    expect(workMonth(s)).toBe("2026-11");
  });
});

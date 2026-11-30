import { describe, expect, it } from "vitest";
import {
  bookAppointment,
  checkServiceArea,
  findAvailableSlots,
  generateSlots,
  handoverToStaff,
  looksUrgent,
  normaliseTime,
  toMonthDay,
} from "./tools";

const NOW = new Date("2026-12-01T00:00:00Z"); // a Tuesday

describe("checkServiceArea", () => {
  it("finds a listed town and its region", () => {
    expect(checkServiceArea("Port Macquarie")).toMatchObject({ covered: true, regionId: "mid-north-coast" });
  });

  it("is case-insensitive and tolerates extra words", () => {
    expect(checkServiceArea("near wollongong NSW")).toMatchObject({ covered: true, regionId: "illawarra-shoalhaven" });
  });

  it("rejects places outside the regions", () => {
    expect(checkServiceArea("Perth")).toMatchObject({ covered: false });
  });

  it("does not match on very short input", () => {
    expect(checkServiceArea("ad")).toMatchObject({ covered: false });
  });
});

describe("generateSlots", () => {
  it("only offers weekday slots after today", () => {
    const slots = generateSlots("Physiotherapy", "adelaide", NOW);
    expect(slots.length).toBeGreaterThan(0);
    for (const s of slots) {
      const day = new Date(`${s.date}T00:00:00Z`).getUTCDay();
      expect(day).not.toBe(0);
      expect(day).not.toBe(6);
      expect(s.date > "2026-12-01").toBe(true);
    }
  });

  it("is deterministic", () => {
    expect(generateSlots("Podiatry", "adelaide", NOW)).toEqual(generateSlots("Podiatry", "adelaide", NOW));
  });
});

describe("findAvailableSlots", () => {
  it("returns at most three slots", () => {
    const out = findAvailableSlots({ service: "Occupational therapy", place: "Goulburn" }, NOW);
    if (!("slots" in out)) throw new Error("expected slots");
    expect(out.slots.length).toBeLessThanOrEqual(3);
  });

  it("respects a morning preference", () => {
    const out = findAvailableSlots({ service: "Physiotherapy", place: "Taree", time_preference: "morning" }, NOW);
    if (!("slots" in out)) throw new Error("expected slots");
    for (const s of out.slots) expect(s.time < "12:00").toBe(true);
  });

  it("rejects unknown services", () => {
    expect(findAvailableSlots({ service: "Massage", place: "Taree" }, NOW)).toHaveProperty("error");
  });
});

describe("bookAppointment", () => {
  const slot = generateSlots("Physiotherapy", "illawarra-shoalhaven", NOW)[0];
  const base = {
    date: slot.date,
    time: slot.time,
    first_name: "Mary",
    service: "Physiotherapy",
    place: "Shellharbour",
    funding_type: "NDIS",
  };

  it("books a slot that was offered", () => {
    const out = bookAppointment(base, NOW);
    expect(out).toHaveProperty("booking");
    if ("booking" in out) {
      expect(out.booking.reference).toMatch(/^SC-\d{5}$/);
      expect(out.booking.date).toBe(slot.date);
    }
  });

  it("refuses a time the agent made up, and lists real free slots", () => {
    const out = bookAppointment({ ...base, date: "2026-12-25", time: "07:30" }, NOW);
    expect(out).toHaveProperty("error");
    expect(out).toHaveProperty("free_slots");
  });

  it("books even when the year is wrong or missing", () => {
    const wrongYear = `2024${slot.date.slice(4)}`;
    expect(bookAppointment({ ...base, date: wrongYear }, NOW)).toHaveProperty("booking");
    const [, month, day] = slot.date.split("-").map(Number);
    const words = `${["January","February","March","April","May","June","July","August","September","October","November","December"][month - 1]} ${day}th`;
    expect(bookAppointment({ ...base, date: words }, NOW)).toHaveProperty("booking");
  });

  it("books from a 12-hour time like '11:00 AM' (what the client sees)", () => {
    const [h, m] = slot.time.split(":").map(Number);
    const twelveHour = `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
    expect(bookAppointment({ ...base, time: twelveHour }, NOW)).toHaveProperty("booking");
  });

  it("refuses private funding where private clients are not accepted", () => {
    expect(bookAppointment({ ...base, funding_type: "Private" }, NOW)).toHaveProperty("error");
  });

  it("requires a first name", () => {
    expect(bookAppointment({ ...base, first_name: "  " }, NOW)).toHaveProperty("error");
  });
});

describe("toMonthDay", () => {
  it.each([
    ["2026-12-04", "12-04"],
    ["2024-12-04", "12-04"],
    ["December 4th", "12-04"],
    ["4 December", "12-04"],
    ["Thu 4 Dec 2026", "12-04"],
    ["dec 14", "12-14"],
  ])("%s -> %s", (input, expected) => expect(toMonthDay(input)).toBe(expected));
});

describe("normaliseTime", () => {
  it.each([
    ["9:00", "09:00"],
    ["09:00", "09:00"],
    ["9am", "09:00"],
    ["11:00 AM", "11:00"],
    ["2pm", "14:00"],
    ["2:00 PM", "14:00"],
    ["12pm", "12:00"],
  ])("%s -> %s", (input, expected) => expect(normaliseTime(input)).toBe(expected));
});

describe("findAvailableSlots after_date", () => {
  it("returns later slots when asked for more options", () => {
    const first = findAvailableSlots({ service: "Positive behaviour support", place: "Adelaide" }, NOW);
    if (!("slots" in first)) throw new Error("expected slots");
    const lastDate = first.slots[first.slots.length - 1].date;
    const more = findAvailableSlots({ service: "Positive behaviour support", place: "Adelaide", after_date: lastDate }, NOW);
    if (!("slots" in more)) throw new Error("expected slots");
    expect(more.slots.length).toBeGreaterThan(0);
    for (const s of more.slots) expect(s.date > lastDate).toBe(true);
  });
});

describe("handoverToStaff", () => {
  it("marks distress as urgent", () => {
    expect(handoverToStaff({ reason: "distress_or_risk", summary: "x" }).handover.urgent).toBe(true);
  });

  it("falls back to 'unsure' for an unknown reason", () => {
    expect(handoverToStaff({ reason: "made_up", summary: "x" }).handover.reason).toBe("unsure");
  });
});

describe("looksUrgent", () => {
  it.each(["I want to hurt myself", "Dad has chest pain", "Mum has fallen and can't get up", "this is an emergency"])(
    "flags %s",
    (text) => expect(looksUrgent(text)).toBe(true),
  );

  it.each(["Mum had a fall last month and needs physio", "Can I book OT for my son?"])("does not flag %s", (text) =>
    expect(looksUrgent(text)).toBe(false),
  );
});

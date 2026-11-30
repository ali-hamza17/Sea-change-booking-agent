import type { ChatCompletionTool } from "openai/resources/chat/completions";
import { FUNDING_TYPES, REGIONS, SERVICES, VISIT_TIMES, type Region } from "./data.js";

/* ------------------------------------------------------------------ */
/* Result types shared with the front end                              */
/* ------------------------------------------------------------------ */

export interface Slot {
  id: string;
  service: string;
  regionId: string;
  /** ISO date, e.g. 2026-12-03 */
  date: string;
  time: string;
  clinician: string;
}

export interface Booking {
  reference: string;
  firstName: string;
  service: string;
  regionName: string;
  fundingType: string;
  date: string;
  time: string;
  clinician: string;
}

export const HANDOVER_REASONS = [
  "clinical_question",
  "distress_or_risk",
  "outside_service_area",
  "funding_not_accepted",
  "complaint",
  "client_asked_for_person",
  "unsure",
] as const;

export type HandoverReason = (typeof HANDOVER_REASONS)[number];

export interface Handover {
  reference: string;
  reason: HandoverReason;
  summary: string;
  urgent: boolean;
}

/* ------------------------------------------------------------------ */
/* Pure tool functions (unit tested, no network)                       */
/* ------------------------------------------------------------------ */

export function findRegion(place: string): Region | undefined {
  const needle = place.trim().toLowerCase();
  if (!needle) return undefined;
  return REGIONS.find((r) =>
    r.places.some((p) => needle.includes(p) || (needle.length >= 4 && p.includes(needle))),
  );
}

export function checkServiceArea(place: string) {
  const region = findRegion(place);
  if (!region) {
    return {
      covered: false,
      message: `"${place}" is not in a listed service region. Offer a handover to the team.`,
      regions: REGIONS.map((r) => r.name),
    };
  }
  return { covered: true, regionId: region.id, regionName: region.name, acceptsPrivate: region.acceptsPrivate };
}

const CLINICIANS = ["Sam", "Priya", "Jordan", "Alex", "Taylor"];

function isWeekday(d: Date) {
  const day = d.getUTCDay();
  return day !== 0 && day !== 6;
}

function toIsoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

function hash(text: string) {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

/**
 * Dummy availability: deterministic for a given service, region and start date,
 * so the same request always shows the same slots (and tests are stable).
 */
export function generateSlots(service: string, regionId: string, from: Date, days = 20): Slot[] {
  const slots: Slot[] = [];
  const start = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  for (let i = 1; slots.length < days * VISIT_TIMES.length && i <= days * 2; i++) {
    const d = new Date(start.getTime() + i * 86_400_000);
    if (!isWeekday(d)) continue;
    for (const time of VISIT_TIMES) {
      const key = `${service}|${regionId}|${toIsoDate(d)}|${time}`;
      // Roughly a third of slots are free.
      if (hash(key) % 3 !== 0) continue;
      slots.push({
        id: `${regionId}:${toIsoDate(d)}:${time.replace(":", "")}:${hash(service) % 1000}`,
        service,
        regionId,
        date: toIsoDate(d),
        time,
        clinician: CLINICIANS[hash(key) % CLINICIANS.length],
      });
    }
  }
  return slots;
}

export type TimePreference = "morning" | "afternoon" | "any";

export function findAvailableSlots(
  args: { service: string; place: string; time_preference?: TimePreference; after_date?: string },
  now: Date,
): { regionName: string; slots: Slot[] } | { error: string } {
  const service = SERVICES.find((s) => s.toLowerCase() === args.service.trim().toLowerCase());
  if (!service) return { error: `Unknown service. Offered services: ${SERVICES.join(", ")}.` };
  const region = findRegion(args.place);
  if (!region) return { error: "That location is outside the service regions. Offer a handover." };

  const pref = args.time_preference ?? "any";
  const after = /^\d{4}-\d{2}-\d{2}$/.test(args.after_date ?? "") ? args.after_date! : "";
  const slots = generateSlots(service, region.id, now)
    .filter((s) => (pref === "any" ? true : pref === "morning" ? s.time < "12:00" : s.time >= "12:00"))
    .filter((s) => s.date > after);
  return { regionName: region.name, slots: slots.slice(0, 3) };
}

export function bookAppointment(
  args: { date: string; time: string; first_name: string; service: string; place: string; funding_type: string },
  now: Date,
): { booking: Booking } | { error: string } {
  const firstName = args.first_name.trim();
  if (!firstName || firstName.length > 40) return { error: "A first name (up to 40 characters) is required." };

  const funding = FUNDING_TYPES.find((f) => f.toLowerCase() === args.funding_type.trim().toLowerCase());
  if (!funding) return { error: `Funding type must be one of: ${FUNDING_TYPES.join(", ")}.` };

  const region = findRegion(args.place);
  if (!region) return { error: "That location is outside the service regions. Offer a handover." };
  if (funding === "Private" && !region.acceptsPrivate) {
    return { error: "Private clients are not accepted in this region. Offer a handover to discuss options." };
  }

  const service = SERVICES.find((s) => s.toLowerCase() === args.service.trim().toLowerCase());
  if (!service) return { error: "Unknown service." };

  // Only genuinely free slots can be booked: the model cannot invent a time.
  // Match on month and day, so a wrong or missing year ("December 4th", "2024-12-04") still finds the slot.
  const time = normaliseTime(args.time);
  const monthDay = toMonthDay(args.date);
  const free = generateSlots(service, region.id, now);
  const slot = free.find((s) => s.date.slice(5) === monthDay && s.time === time);
  if (!slot) {
    return {
      error: "No free appointment at that date and time. Offer these instead, or hand over if this keeps failing.",
      free_slots: free.slice(0, 3),
    } as { error: string };
  }

  return {
    booking: {
      reference: `SC-${(hash(slot.id + firstName) % 90000) + 10000}`,
      firstName,
      service,
      regionName: region.name,
      fundingType: funding,
      date: slot.date,
      time: slot.time,
      clinician: slot.clinician,
    },
  };
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * Returns "MM-DD" from "2026-12-04", "2024-12-04", "December 4th", "4 December", "Thu 4 Dec" etc.
 * Slots only exist in the next few weeks, so month + day is enough to identify one.
 */
export function toMonthDay(input: string): string {
  const text = input.trim().toLowerCase();
  const iso = text.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return `${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  const monthIndex = MONTHS.findIndex((m) => new RegExp(`\\b${m}`).test(text));
  const day = text.match(/\b(\d{1,2})(st|nd|rd|th)?\b/);
  if (monthIndex >= 0 && day) return `${String(monthIndex + 1).padStart(2, "0")}-${day[1].padStart(2, "0")}`;
  return text;
}

/** Accepts "9:00", "09:00", "9am", "11:00 AM", "2pm" and returns "HH:MM" (24-hour). */
export function normaliseTime(input: string): string {
  const m = input.trim().toLowerCase().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (!m) return input.trim();
  let hour = Number(m[1]);
  const minute = m[2] ?? "00";
  if (m[3] === "pm" && hour < 12) hour += 12;
  if (m[3] === "am" && hour === 12) hour = 0;
  return `${String(hour).padStart(2, "0")}:${minute}`;
}

export function handoverToStaff(args: { reason: string; summary: string }): { handover: Handover } {
  const reason = (HANDOVER_REASONS as readonly string[]).includes(args.reason)
    ? (args.reason as HandoverReason)
    : "unsure";
  const summary = args.summary.trim().slice(0, 500) || "Client asked to speak with the team.";
  return {
    handover: {
      reference: `HO-${(hash(reason + summary) % 9000) + 1000}`,
      reason,
      summary,
      urgent: reason === "distress_or_risk",
    },
  };
}

/* ------------------------------------------------------------------ */
/* Safety net that runs before the model                               */
/* ------------------------------------------------------------------ */

const URGENT_PATTERNS = [
  /suicid/i,
  /kill (my|him|her)self/i,
  /hurt (my|him|her)self/i,
  /self[- ]?harm/i,
  /want to die/i,
  /chest pain/i,
  /can'?t breathe/i,
  /(fallen|fell)\b.{0,40}can'?t get up/i,
  /unconscious/i,
  /emergency/i,
];

/** True when a message may describe an emergency or risk of harm. */
export function looksUrgent(text: string): boolean {
  return URGENT_PATTERNS.some((p) => p.test(text));
}

export const URGENT_REPLY =
  "I'm sorry you're dealing with this. If anyone is in immediate danger, please call 000 now. " +
  "For crisis support you can call Lifeline on 13 11 14, any time. " +
  "I've also flagged this conversation for our team so a person can follow up with you.";

/* ------------------------------------------------------------------ */
/* Tool schemas given to the model                                     */
/* ------------------------------------------------------------------ */

export const TOOL_DEFINITIONS: ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "check_service_area",
      description: "Check whether a suburb, town or region is inside a service region.",
      parameters: {
        type: "object",
        properties: { place: { type: "string", description: "Suburb, town or region the client gave." } },
        required: ["place"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "find_available_slots",
      description: "Find up to 3 available home-visit appointments for a service in the client's area.",
      parameters: {
        type: "object",
        properties: {
          service: { type: "string", enum: [...SERVICES] },
          place: { type: "string" },
          time_preference: { type: "string", enum: ["morning", "afternoon", "any"] },
          after_date: {
            type: "string",
            description: "YYYY-MM-DD. Only return slots after this date. Use it when the client wants more or later options.",
          },
        },
        required: ["service", "place"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_appointment",
      description:
        "Book a slot returned by find_available_slots, using its date and time. Only call after the client has confirmed it.",
      parameters: {
        type: "object",
        properties: {
          date: { type: "string", description: "YYYY-MM-DD, exactly as returned by find_available_slots." },
          time: { type: "string", description: "HH:MM (24-hour), exactly as returned by find_available_slots." },
          first_name: { type: "string" },
          service: { type: "string", enum: [...SERVICES] },
          place: { type: "string" },
          funding_type: { type: "string", enum: [...FUNDING_TYPES] },
        },
        required: ["date", "time", "first_name", "service", "place", "funding_type"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "handover_to_staff",
      description:
        "Hand the conversation to a staff member. Use for clinical questions, distress or risk, locations outside the service regions, funding that is not accepted, complaints, when the client asks for a person, or whenever you are unsure.",
      parameters: {
        type: "object",
        properties: {
          reason: { type: "string", enum: [...HANDOVER_REASONS] },
          summary: { type: "string", description: "One or two sentences for the staff member. No clinical detail." },
        },
        required: ["reason", "summary"],
        additionalProperties: false,
      },
    },
  },
];

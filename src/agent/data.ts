/**
 * Demo reference data.
 *
 * Services and regions are taken from the provider's public website.
 * Everything else (clinician availability, booking references) is dummy data
 * generated for the demo. No real client or clinician data is used.
 */

export const SERVICES = [
  "Physiotherapy",
  "Occupational therapy",
  "Dietetics",
  "Podiatry",
  "Positive behaviour support",
] as const;

export type Service = (typeof SERVICES)[number];

export const FUNDING_TYPES = ["NDIS", "Aged care / Home Care Package", "Private"] as const;

export type FundingType = (typeof FUNDING_TYPES)[number];

export interface Region {
  id: string;
  name: string;
  /** Lower-case place names that map to this region. */
  places: string[];
  /** Whether private (self-funded) clients are accepted in this region. */
  acceptsPrivate: boolean;
}

export const REGIONS: Region[] = [
  {
    id: "illawarra-shoalhaven",
    name: "Illawarra & Shoalhaven (NSW)",
    places: ["illawarra", "shoalhaven", "wollongong", "shellharbour", "bawley point"],
    acceptsPrivate: false,
  },
  {
    id: "mid-north-coast",
    name: "Mid North Coast (NSW)",
    places: ["mid north coast", "port macquarie", "taree", "kempsey"],
    acceptsPrivate: false,
  },
  {
    id: "goulburn-canberra",
    name: "Goulburn / Canberra (NSW & ACT)",
    places: ["goulburn", "canberra", "yass", "moss vale", "queanbeyan"],
    acceptsPrivate: true,
  },
  {
    id: "adelaide",
    name: "Adelaide (SA)",
    places: ["adelaide"],
    acceptsPrivate: true,
  },
];

/** Times of day a clinician can visit, in local time. */
export const VISIT_TIMES = ["09:00", "11:00", "14:00"] as const;

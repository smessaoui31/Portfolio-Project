import { expect, test } from "vitest";
import { ovenStatus } from "./oven";
import type { ServiceWindowLike } from "./types";

// The seeded hours: Monday to Friday 18:00-22:00, weekends 12:00-13:30 and 18:00-22:00.
const HOURS: ServiceWindowLike[] = [
  ...[1, 2, 3, 4, 5].map((weekday) => ({ weekday, opensAt: "18:00", closesAt: "22:00" })),
  ...[6, 7].flatMap((weekday) => [
    { weekday, opensAt: "12:00", closesAt: "13:30" },
    { weekday, opensAt: "18:00", closesAt: "22:00" },
  ]),
];

const at = (iso: string, hours = HOURS, closures: string[] = []) => ovenStatus({ now: new Date(iso), hours, closures });

// 2026-11-19 is a Thursday; Paris is UTC+1 in November.
test("the oven is lit during a service", () => {
  expect(at("2026-11-19T18:02:00Z")).toEqual({ lit: true, label: "Le four est allumé · jusqu'à 22 h" });
});

test("the opening minute counts as open", () => {
  expect(at("2026-11-19T17:00:00Z").lit).toBe(true);
});

test("the closing minute counts as closed", () => {
  expect(at("2026-11-19T21:00:00Z")).toEqual({ lit: false, label: "Four éteint · on rallume demain à 18 h" });
});

test("before the first service of the day", () => {
  expect(at("2026-11-19T09:00:00Z")).toEqual({ lit: false, label: "On allume le four à 18 h" });
});

test("between two services of the day", () => {
  expect(at("2026-11-21T14:00:00Z")).toEqual({ lit: false, label: "Le four se repose · on rallume à 18 h" });
});

test("the next service is tomorrow at noon", () => {
  expect(at("2026-11-20T22:00:00Z")).toEqual({ lit: false, label: "Four éteint · on rallume demain à 12 h" });
});

test("half hours are written out", () => {
  expect(at("2026-11-19T09:00:00Z", [{ weekday: 4, opensAt: "12:30", closesAt: "14:00" }]).label).toBe(
    "On allume le four à 12 h 30",
  );
});

test("an exceptional closure today wins even during service hours", () => {
  expect(at("2026-11-19T18:02:00Z", HOURS, ["2026-11-19"])).toEqual({
    lit: false,
    label: "Fermé aujourd'hui · on rallume demain à 18 h",
  });
});

test("a closed day is skipped when looking for the next service", () => {
  expect(at("2026-11-19T22:00:00Z", HOURS, ["2026-11-20"]).label).toBe("Four éteint · on rallume samedi à 12 h");
});

test("a service six days away is named by its weekday", () => {
  expect(at("2026-11-17T09:00:00Z", [{ weekday: 1, opensAt: "18:00", closesAt: "22:00" }]).label).toBe(
    "Four éteint · on rallume lundi à 18 h",
  );
});

test("an oven lit once a week announces next week's service", () => {
  expect(at("2026-11-19T22:00:00Z", [{ weekday: 4, opensAt: "18:00", closesAt: "22:00" }]).label).toBe(
    "Four éteint · on rallume jeudi à 18 h",
  );
});

test("no opening hours at all", () => {
  expect(at("2026-11-19T18:02:00Z", [])).toEqual({ lit: false, label: "Four éteint pour le moment" });
});

test("closed today with no opening hours at all", () => {
  expect(at("2026-11-19T18:02:00Z", [], ["2026-11-19"])).toEqual({ lit: false, label: "Fermé aujourd'hui" });
});

test("the night before the switch to winter time", () => {
  expect(at("2026-10-24T21:00:00Z").label).toBe("Four éteint · on rallume demain à 12 h");
});

test("the day of the switch to winter time", () => {
  expect(at("2026-10-25T11:30:00Z")).toEqual({ lit: true, label: "Le four est allumé · jusqu'à 13 h 30" });
});

test("the day of the switch to summer time", () => {
  expect(at("2026-03-29T16:30:00Z")).toEqual({ lit: true, label: "Le four est allumé · jusqu'à 22 h" });
});

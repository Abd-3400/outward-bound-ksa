import { test } from "node:test";
import assert from "node:assert/strict";
import { toDays } from "../../src/lib/weather/forecast";

const step = (time: string, t: number, wind: number, rain1?: number, rain6?: number, code = "clearsky_day", gust?: number) => ({
  time,
  data: {
    instant: { details: { air_temperature: t, wind_speed: wind, wind_speed_of_gust: gust } },
    ...(rain1 != null ? { next_1_hours: { summary: { symbol_code: code }, details: { precipitation_amount: rain1, probability_of_precipitation: 80 } } } : {}),
    ...(rain6 != null ? { next_6_hours: { summary: { symbol_code: code }, details: { precipitation_amount: rain6 } } } : {}),
  },
});

test("groups met.no steps into Riyadh days", () => {
  const days = toDays([
    step("2027-01-10T20:00:00Z", 12, 2, 0),            // 23:00 Riyadh, Jan 10
    step("2027-01-10T21:00:00Z", 11, 3, 1.5, 4, "rainshowers_night"), // 00:00 Riyadh, Jan 11 → hourly rain counts, not the 6 h total
    step("2027-01-10T22:00:00Z", 10, 10, 2.5, 3, "heavyrainandthunder", 15),
    step("2027-01-11T09:00:00Z", 24, 5, 0, 0, "cloudy"),
  ]);
  assert.equal(days.length, 2);
  const d = days.find((x) => x.day === "2027-01-11")!;
  assert.equal(d.precip_mm, 4);
  assert.equal(d.wind_kmh, 36);
  assert.equal(d.gust_kmh, 54);
  assert.equal(d.temp_max, 24);
  assert.equal(d.temp_min, 10);
  assert.equal(d.thunder, true);
  assert.equal(d.symbol, "cloudy"); // the step closest to noon
});

test("six-hour steps are summed without double counting", () => {
  const days = toDays([
    step("2027-01-20T03:00:00Z", 20, 1, undefined, 2),
    step("2027-01-20T09:00:00Z", 30, 1, undefined, 1),
  ]);
  assert.equal(days[0].precip_mm, 3);
});

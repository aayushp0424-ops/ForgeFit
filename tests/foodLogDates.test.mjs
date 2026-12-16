import assert from "node:assert/strict";
import { test } from "node:test";
import { foodLogDates } from "../lib/foodLogDates.ts";
test("one local diary date remains valid", () => {
  assert.deepEqual(foodLogDates("2026-12-15", []), ["2026-12-15"]);
});
test("up to seven independent dates are preserved in review order", () => {
  const extra = ["2026-12-16", "2026-12-18", "2026-12-17", "2026-12-19", "2026-12-21", "2027-01-01"];
  assert.deepEqual(foodLogDates("2026-12-15", extra), ["2026-12-15", ...extra]);
  assert.equal(foodLogDates("2026-12-15", [...extra, "2027-01-02"]), null);
});
test("duplicates, blank, impossible, and non-canonical dates fail closed", () => {
  for (const extra of [["2026-12-15"], ["2026-12-17", "2026-12-17"], [""], ["2026-02-29"], ["2026-2-09"], ["2026-12-17\n"]]) {
    assert.equal(foodLogDates("2026-12-15", extra), null);
  }
  assert.deepEqual(foodLogDates("2028-02-29", []), ["2028-02-29"]);
});

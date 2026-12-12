import { test } from "node:test";
import assert from "node:assert/strict";
import { compact } from "../src/shared/core.ts";
import { Examples, checks, forecast } from "../src/model.ts";

test("checks catch begging, links, dashes", () => {
  const bad = checks("look at this — wow #ai https://a.b\nbookmark this");
  assert.equal(bad.filter((c) => !c.ok).length >= 5, true);
  assert.equal(checks("Nike paid Tiger Woods $100 million for two seconds").every((c) => c.ok), true);
  assert.equal(compact(324000), "324K");
});

test("forecast: followers matter, numbers stay sane, closest posts skip the author", () => {
  const d = "Nike paid Tiger Woods $100 million, the richest endorsement deal in sports";
  const a = forecast(d, 500), b = forecast(d, 50000);
  assert.ok(a.chance < b.chance && a.low < a.high && a.chance > 0 && b.chance < 1);
  assert.equal(Number.isFinite(forecast("constructor toString ???", 0).chance), true);
  const ex = new Examples([["1", "me", "grok bot runs my shop", 10, 1], ["2", "you", "grok bot runs my etsy shop", 20, 1], ["3", "x", "nothing alike here", 5, 1]]);
  assert.deepEqual(ex.closest("my shop is run by grok bot", 5, "me").map((m) => m.id), ["2"]);
});

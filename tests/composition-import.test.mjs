import test from "node:test";
import assert from "node:assert/strict";
import { parseComposition, compositionState, parseValue } from "../src/lib/composition-import.mjs";

const allowed = ["Bi", "Tm", "Eu", "Er"];

test("markdown table with blank-as-zero cells", () => {
  const text = `| セット | Bi | Tm | Eu |
|---|---|---|---|
| 1 | 0.194 | 0.322 | 0.002 |
| 2 | 0.238 | 1.616 | 0.008 |
| 3 | 0.262 | 0.789 | 0.015 |
| 4 | 0.381 | 0.583 | 0（空欄） |`;
  const parsed = parseComposition(text, { allowedElements: allowed });
  assert.equal(parsed.error, "");
  assert.deepEqual(parsed.elements, ["Bi", "Tm", "Eu"]);
  assert.equal(parsed.rows.length, 4);
  assert.equal(parsed.rows[3].values.Eu, "0");
  assert.equal(parsed.decimals, 3);
  const state = compositionState(parsed, [0, 1, 2, 3]);
  assert.equal(state.setCount, 4);
  assert.deepEqual(state.concentrationSets[2], { Bi: "0.238", Tm: "1.616", Eu: "0.008" });
});

test("PhosNavia recommendation CSV keeps sample_id and ignores prediction columns", () => {
  const csv = `rank,sample_id,Bi_pct,Tm_pct,Eu_pct,predicted_score,predicted_x,reason,mode,created_at
1,suggest_000001,1.198374,1.0779,0.0,0.75,0.337,"qLogEI, 改善量",continuous,2026-06-17T15:21:44
2,suggest_000002,0.0,0.617378,0.0,0.75,0.337,x,continuous,2026-06-17T15:21:44`;
  const parsed = parseComposition("﻿" + csv, { allowedElements: allowed });
  assert.equal(parsed.error, "");
  assert.equal(parsed.source, "phosnavia");
  assert.deepEqual(parsed.elements, ["Bi", "Tm", "Eu"]);
  assert.equal(parsed.rows[0].label, "suggest_000001");
  assert.equal(parsed.rows[0].values.Bi, "1.198374");
  assert.equal(parsed.rows[0].values.Eu, "0");
  assert.equal(parsed.decimals, 6);
  const state = compositionState(parsed, [1]);
  assert.equal(state.setCount, 1);
  assert.equal(state.setLabels[1], "suggest_000002");
});

test("tab-separated paste, headerless fallback and validation errors", () => {
  assert.equal(parseComposition("Bi\tTm\n0.1\t0.2", { allowedElements: allowed }).rows[0].values.Tm, "0.2");
  const headerless = parseComposition("1\t0.1\t0.2\n2\t0.3\t0.4", { allowedElements: allowed, fallbackElements: ["Bi", "Tm"] });
  assert.equal(headerless.error, "");
  assert.equal(headerless.rows[1].values.Tm, "0.4");
  assert.match(parseComposition("0.1,0.2", { allowedElements: allowed }).error, /見出し/);
  assert.match(parseComposition("Y,Tm\n1,2", { allowedElements: allowed }).error, /選べません/);
  assert.match(parseComposition("Bi,Tm\nabc,2", { allowedElements: allowed }).error, /数値/);
  assert.match(parseComposition("Bi,Tm\n60,50", { allowedElements: allowed }).error, /合計/);
  assert.equal(parseValue(".5"), "0.5");
  assert.equal(parseValue("1.2300"), "1.23");
});

test("set-number columns are not treated as sample IDs", () => {
  const parsed = parseComposition("セット,Bi\n1,0.1\n2,0.2", { allowedElements: allowed });
  assert.equal(parsed.rows[0].label, "");
});

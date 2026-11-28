import test from "node:test";
import assert from "node:assert/strict";
import { RESULT_ORDER_VERSION, restoreResultOrder } from "../src/lib/result-order.mjs";

test("new and legacy browsers start with materials grouped across sets", () => {
  assert.equal(restoreResultOrder(null, null), "material");
  assert.equal(restoreResultOrder("set", null), "material");
  assert.equal(restoreResultOrder("set", "old"), "material");
});

test("explicit choices made after migration remain saved", () => {
  assert.equal(restoreResultOrder("set", RESULT_ORDER_VERSION), "set");
  assert.equal(restoreResultOrder("material", RESULT_ORDER_VERSION), "material");
  assert.equal(restoreResultOrder("invalid", RESULT_ORDER_VERSION), "material");
});

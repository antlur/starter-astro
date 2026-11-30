import assert from "node:assert/strict";
import test from "node:test";
import { horizontalSwipeStep } from "../src/blocks/hero/swipe";

test("recognizes only deliberate horizontal Hero swipes in either direction", () => {
  assert.equal(horizontalSwipeStep(-40, 4), 1);
  assert.equal(horizontalSwipeStep(40, -4), -1);
  assert.equal(horizontalSwipeStep(-95, 44), 1);
  for (const [x, y] of [[0, 0], [39, -2], [-39, 2], [18, 108], [-80, 64], [70, 72]]) {
    assert.equal(horizontalSwipeStep(x, y), 0);
  }
});

// Check 6's client state (CLAUDE.md section 10.2): throttling, "not checked"
// degradation and staleness. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";

import { createTypeCheck, failureKind } from "../src/lib/capture/typeCheck.js";

test("at most one request per second, one at a time, only when ready", () => {
  const tc = createTypeCheck();
  assert.equal(tc.shouldSend(0, false), false);
  assert.equal(tc.shouldSend(0, true), true);
  tc.sent(0);
  assert.equal(tc.shouldSend(1500, true), false, "still in flight");
  tc.answered(true, 300);
  assert.equal(tc.shouldSend(900, true), false, "throttled to 1/s");
  assert.equal(tc.shouldSend(1000, true), true);
});

test("answers are true / false and go stale", () => {
  const tc = createTypeCheck();
  assert.equal(tc.value(0), undefined);
  tc.sent(0);
  tc.answered(true, 100);
  assert.equal(tc.value(1000), true);
  assert.equal(tc.value(3000), undefined, "stale after 2.5 s");
  tc.sent(3000);
  tc.answered(false, 3100);
  assert.equal(tc.value(3200), false);
});

test("server unavailable: 'not checked' and a pause, without flicker", () => {
  const tc = createTypeCheck();
  tc.sent(0);
  tc.failed("unavailable", 50);
  assert.equal(tc.value(100), null);
  assert.equal(tc.shouldSend(2000, true), false, "paused");
  assert.equal(tc.shouldSend(5100, true), true);
  tc.sent(5100);
  assert.equal(tc.value(5200), null, "still 'not checked' while asking again");
});

test("timeouts and errors mean 'not checked'; 429 changes nothing", () => {
  const tc = createTypeCheck();
  tc.sent(0);
  tc.answered(true, 100);
  tc.sent(1100);
  tc.failed("rate_limited", 1200);
  assert.equal(tc.value(1300), true);
  tc.sent(2200);
  tc.failed("error", 3700);
  assert.equal(tc.value(3800), null);
  assert.equal(failureKind({ status: 503 }), "unavailable");
  assert.equal(failureKind({ status: 429 }), "rate_limited");
  assert.equal(failureKind({ name: "AbortError" }), "error");
});

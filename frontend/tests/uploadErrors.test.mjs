// The upload screen's error wording (QA: a raw "502 - Bad Gateway").
import { test } from "node:test";
import assert from "node:assert/strict";

import { uploadErrorMessage } from "../src/lib/uploadErrors.js";

test("a proxy's 502 page becomes a plain sentence", () => {
  const msg = uploadErrorMessage({ status: 502, code: "HTTP_502", message: "502 - Bad Gateway" });
  assert.match(msg, /didn't answer in time/);
  assert.doesNotMatch(msg, /Bad Gateway/);
});

test("our own JSON 503 keeps its message", () => {
  const msg = uploadErrorMessage({ status: 503, code: "STORAGE_UNAVAILABLE", message: "Storage is down." });
  assert.equal(msg, "Storage is down.");
});

test("signed out and unknown errors", () => {
  assert.match(uploadErrorMessage({ status: 401 }), /signed out/);
  assert.match(uploadErrorMessage({}), /Upload failed/);
});

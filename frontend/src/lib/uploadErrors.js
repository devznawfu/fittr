// Plain words for a garment upload that failed (POST /api/items).

export function uploadErrorMessage(err) {
  if (err?.status === 401) {
    return "You're signed out, so the photo wasn't saved. Sign in again, then come back and retry.";
  }
  // A gateway page (502/503/504 HTML from the proxy in front of the API), not
  // our JSON error shape: the API didn't answer in time, so we can't tell
  // whether the photo landed.
  if ([502, 503, 504].includes(err?.status) && String(err?.code || "").startsWith("HTTP_")) {
    return "The server didn't answer in time. If the piece doesn't show up in your closet in a minute, try again or retake the photo.";
  }
  return err?.message || "Upload failed. Check the photo and try again.";
}

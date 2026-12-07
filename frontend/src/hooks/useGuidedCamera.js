import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { captureApi } from "../lib/api";
import { readPrefs } from "../lib/prefs";
import {
  ANALYSIS_HEIGHT,
  ANALYSIS_WIDTH,
  CHECKS,
  THRESHOLDS,
  allGreen,
  analyzeFrame,
  buildContext,
  createSteadyTracker,
} from "../lib/capture/checks";
import { canvasToBlob, drawCrop, grabPhoto } from "../lib/capture/frames";
import { OUTLINES } from "../lib/capture/outlines";
import { createTypeCheck, failureKind } from "../lib/capture/typeCheck";

const FRAME_MS = 100; // ~10 fps analysis
const CHECK_FRAME_SIDE = 224; // /api/capture/check: long side <= 224 px, <= 60 KB
const CHECK_TIMEOUT_MS = 1500;

export const EMPTY_CHECKS = {
  light: false, steady: false, background: false, in_frame: false, fills: false, type: undefined,
};

/** The checks as sent with the upload: undefined (waiting) becomes null. */
export function checksPayload(checks) {
  return Object.fromEntries(CHECKS.map(({ key }) => [key, checks[key] === undefined ? null : checks[key]]));
}

/**
 * The live camera for one capture type (CLAUDE.md section 10): opens the rear
 * camera, runs checks 1-5 on ~10 fps analysis frames, asks the server for
 * check 6 at most once a second, and auto-captures after 800 ms all green.
 * Every media track is stopped on unmount.
 */
export function useGuidedCamera(captureType, onCapture) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const capturingRef = useRef(false);
  const checksRef = useRef(EMPTY_CHECKS);

  const [camera, setCamera] = useState("starting"); // starting | live | denied | unavailable
  const [checks, setChecks] = useState(EMPTY_CHECKS);
  const [metrics, setMetrics] = useState(null);
  const [capturing, setCapturing] = useState(false);

  const context = useMemo(() => buildContext(OUTLINES[captureType.key]), [captureType.key]);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function start() {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setCamera("unavailable");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1440 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
        setCamera("live");
      } catch (err) {
        setCamera(err?.name === "NotAllowedError" || err?.name === "SecurityError" ? "denied" : "unavailable");
      }
    }
    start();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [stopCamera]);

  const capture = useCallback(async () => {
    const video = videoRef.current;
    if (capturingRef.current || !video?.videoWidth) return;
    capturingRef.current = true;
    setCapturing(true);
    const payload = checksPayload(checksRef.current);
    const file = await grabPhoto(video, `${captureType.key}-capture.jpg`);
    if (navigator.vibrate && readPrefs().buzz) navigator.vibrate(50);
    stopCamera();
    onCapture(file, payload);
  }, [captureType.key, onCapture, stopCamera]);

  useEffect(() => {
    if (camera !== "live") return undefined;
    const steady = createSteadyTracker();
    const typeCheck = createTypeCheck();
    const analysisCanvas = document.createElement("canvas");
    const checkCanvas = document.createElement("canvas");
    const controllers = new Set();
    let greenSince = null;

    async function askServer(video) {
      typeCheck.sent(performance.now());
      const scale = CHECK_FRAME_SIDE / ANALYSIS_HEIGHT;
      drawCrop(video, checkCanvas, Math.round(ANALYSIS_WIDTH * scale), CHECK_FRAME_SIDE);
      const blob = await canvasToBlob(checkCanvas, "image/jpeg", 0.7);
      const controller = new AbortController();
      controllers.add(controller);
      const timer = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);
      try {
        const res = await captureApi.check(blob, captureType.key, { signal: controller.signal });
        typeCheck.answered(res.match, performance.now());
      } catch (err) {
        typeCheck.failed(failureKind(err), performance.now());
      } finally {
        clearTimeout(timer);
        controllers.delete(controller);
      }
    }

    const id = setInterval(() => {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || !video.videoWidth || capturingRef.current) return;
      const ctx = drawCrop(video, analysisCanvas, ANALYSIS_WIDTH, ANALYSIS_HEIGHT);
      const result = analyzeFrame(ctx.getImageData(0, 0, ANALYSIS_WIDTH, ANALYSIS_HEIGHT), context);
      const now = performance.now();
      const still = steady.update(result.luma, now);

      if (typeCheck.shouldSend(now, result.checks.light && result.checks.background)) askServer(video);

      const next = { ...result.checks, steady: still.pass, type: typeCheck.value(now) };
      checksRef.current = next;
      setChecks(next);
      setMetrics(result.metrics);

      if (allGreen(next)) {
        if (greenSince === null) greenSince = now;
        if (now - greenSince >= THRESHOLDS.allGreenHoldMs) capture();
      } else {
        greenSince = null;
      }
    }, FRAME_MS);

    return () => {
      clearInterval(id);
      controllers.forEach((c) => c.abort());
    };
  }, [camera, captureType.key, context, capture]);

  return { videoRef, camera, checks, metrics, capturing, capture, stopCamera };
}

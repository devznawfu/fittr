import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/router";
import { itemsApi } from "../../lib/api";
import { useAuth } from "../../hooks/useAuth";
import ZineShell from "../../components/zine/ZineShell";
import { compressImage } from "../../lib/imageCompression";
import TypePicker from "../../components/capture/TypePicker";
import LiveGuide from "../../components/capture/LiveGuide";
import ProcessingReceipt from "../../components/capture/ProcessingReceipt";
import { CAPTURE_TYPES } from "../../lib/capture/outlines";
import { uploadErrorMessage } from "../../lib/uploadErrors";

const POLL_MS = 1500;

/**
 * Guided capture (CLAUDE.md section 10): pick type -> live camera with six
 * checks -> processing receipt. Thrift Zine screens 06-08. The upload is the
 * normal POST /api/items, plus capture_type and capture_checks (no checks =
 * gallery photo, which the server marks for review).
 */
export default function UploadPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [step, setStep] = useState("pick"); // pick | camera | processing
  const [captureType, setCaptureType] = useState(null);
  const [checks, setChecks] = useState(null);
  const [jobId, setJobId] = useState(null);
  const [job, setJob] = useState(null);
  const [item, setItem] = useState(null);
  const [error, setError] = useState("");
  const [retakeNote, setRetakeNote] = useState("");
  const lastUpload = useRef(null);
  // The item row this upload created (exists from the 202 on, even if the
  // job later fails), so a retake can remove it.
  const itemId = useRef(null);

  // /wardrobe/upload?type=shoes (the closet's add tile) skips the picker.
  useEffect(() => {
    if (!router.isReady) return;
    const preset = CAPTURE_TYPES.find((t) => t.key === router.query.type);
    if (preset) {
      setCaptureType(preset);
      setStep("camera");
    }
  }, [router.isReady, router.query.type]);

  const submit = useCallback(
    async (file, capturedChecks) => {
      lastUpload.current = { file, capturedChecks };
      setStep("processing");
      setChecks(capturedChecks);
      setJobId(null);
      setJob(null);
      setItem(null);
      setError("");
      itemId.current = null;
      try {
        const optimized = await compressImage(file, { maxDimension: 2000, maxSizeBytes: 4 * 1024 * 1024, quality: 0.85 });
        const formData = new FormData();
        formData.append("file", optimized);
        formData.append("capture_type", captureType.key);
        if (capturedChecks) formData.append("capture_checks", JSON.stringify(capturedChecks));
        const data = await itemsApi.uploadGarment(formData);
        itemId.current = data.item_id || null;
        setJobId(data.job_id);
      } catch (err) {
        setError(uploadErrorMessage(err));
      }
    },
    [captureType]
  );

  const onGallery = useCallback((file) => submit(file, null), [submit]);

  // Poll the CV job (section 6: every ~1.5 s until completed / failed).
  useEffect(() => {
    if (!jobId) return undefined;
    let stopped = false;
    const id = setInterval(async () => {
      try {
        const data = await itemsApi.pollJob(jobId);
        if (stopped) return;
        setJob(data);
        if (data.status === "completed") {
          clearInterval(id);
          setItem(data.item);
        } else if (data.status === "failed") {
          clearInterval(id);
          setError(data.error_message || "The garment couldn't be processed. The photo was kept; try again.");
        }
      } catch {
        // A missed poll is retried on the next tick.
      }
    }, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [jobId]);

  const clearRun = () => {
    setJobId(null);
    setJob(null);
    setItem(null);
    setError("");
    setChecks(null);
    setRetakeNote("");
    lastUpload.current = null;
    itemId.current = null;
  };

  const startOver = () => {
    clearRun();
    setStep("pick");
    setCaptureType(null);
  };

  // Back to the camera with the same type. The piece this photo made is
  // deleted first (a filed one is replaced, a failed one would only sit in
  // the closet); if a filed piece can't be deleted, stay and say so.
  const retake = async () => {
    const id = item?.id || itemId.current;
    if (id) {
      try {
        await itemsApi.deleteItem(id);
      } catch (err) {
        if (item && err.status !== 404) {
          setRetakeNote("Couldn't remove this piece, so the camera didn't open. Try again in a moment.");
          return;
        }
      }
    }
    clearRun();
    setStep("camera");
  };

  // Send the same photo again. A failed piece from the last try is removed
  // first, so a retry never leaves a dead card in the closet.
  const retry = async () => {
    const { file, capturedChecks } = lastUpload.current;
    if (itemId.current) await itemsApi.deleteItem(itemId.current).catch(() => {});
    submit(file, capturedChecks);
  };

  return (
    <ZineShell title="Add a piece" nav={step !== "camera"} authWhat="the camera (your photos go to your own closet)">
      {user && step === "pick" && (
        <TypePicker
          onPick={(t) => {
            setCaptureType(t);
            setStep("camera");
          }}
        />
      )}
      {user && step === "camera" && captureType && (
        <LiveGuide
          key={captureType.key}
          captureType={captureType}
          onCapture={submit}
          onGallery={onGallery}
          onBack={() => setStep("pick")}
        />
      )}
      {user && step === "processing" && (
        <ProcessingReceipt
          captureType={captureType}
          checks={checks}
          job={job}
          item={item}
          error={error}
          onAnother={startOver}
          onRetake={retake}
          retakeNote={retakeNote}
          onRetry={lastUpload.current ? retry : null}
        />
      )}
    </ZineShell>
  );
}

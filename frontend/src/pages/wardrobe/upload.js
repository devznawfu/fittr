import React, { useCallback, useEffect, useRef, useState } from "react";
import Head from "next/head";
import Link from "next/link";
import { itemsApi } from "../../lib/api";
import { useAuth } from "../../hooks/useAuth";
import { compressImage } from "../../lib/imageCompression";
import TypePicker from "../../components/capture/TypePicker";
import LiveGuide from "../../components/capture/LiveGuide";
import ProcessingReceipt from "../../components/capture/ProcessingReceipt";

const POLL_MS = 1500;

/**
 * Guided capture (CLAUDE.md section 10): pick type -> live camera with six
 * checks -> processing receipt. Thrift Zine screens 06-08. The upload is the
 * normal POST /api/items, plus capture_type and capture_checks (no checks =
 * gallery photo, which the server marks for review).
 */
function SignedOut() {
  return (
    <section className="zine-card zine-shadow p-5 space-y-3">
      <span className="zine-stamp text-lg">Signed out</span>
      <p className="text-sm">
        Sign in with Google first. Your photos are saved to your own closet, so the camera needs to know who you are.
      </p>
      <Link href="/login" className="zine-btn zine-btn-primary w-full">
        Sign in
      </Link>
    </section>
  );
}

export default function UploadPage() {
  const { user, loading: authLoading } = useAuth();
  const [step, setStep] = useState("pick"); // pick | camera | processing
  const [captureType, setCaptureType] = useState(null);
  const [checks, setChecks] = useState(null);
  const [jobId, setJobId] = useState(null);
  const [job, setJob] = useState(null);
  const [item, setItem] = useState(null);
  const [error, setError] = useState("");
  const lastUpload = useRef(null);

  const submit = useCallback(
    async (file, capturedChecks) => {
      lastUpload.current = { file, capturedChecks };
      setStep("processing");
      setChecks(capturedChecks);
      setJobId(null);
      setJob(null);
      setItem(null);
      setError("");
      try {
        const optimized = await compressImage(file, { maxDimension: 2000, maxSizeBytes: 4 * 1024 * 1024, quality: 0.85 });
        const formData = new FormData();
        formData.append("file", optimized);
        formData.append("capture_type", captureType.key);
        if (capturedChecks) formData.append("capture_checks", JSON.stringify(capturedChecks));
        const data = await itemsApi.uploadGarment(formData);
        setJobId(data.job_id);
      } catch (err) {
        setError(
          err.status === 401
            ? "You're signed out, so the photo wasn't saved. Sign in again, then come back and retry."
            : err.message || "Upload failed. Check the photo and try again."
        );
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

  const startOver = () => {
    setStep("pick");
    setCaptureType(null);
    setJobId(null);
    setJob(null);
    setItem(null);
    setError("");
  };

  return (
    <div className="zine zine-grain min-h-screen">
      <Head>
        <title>Add a piece · fittr</title>
      </Head>
      <header className="max-w-md mx-auto px-5 pt-5 pb-3 flex items-center justify-between">
        <Link href="/wardrobe" className="zine-btn zine-btn-paper">
          &larr; Closet
        </Link>
        <span className="zine-display text-3xl">
          fittr<span className="text-zine-tomato">.</span>
        </span>
      </header>
      <div className="zine-checker" aria-hidden="true" />
      <main className="max-w-md mx-auto px-5 py-6">
        {authLoading && <p className="zine-note text-lg text-zine-ink-muted">checking who you are...</p>}
        {!authLoading && !user && step !== "processing" && <SignedOut />}
        {!authLoading && user && step === "pick" && (
          <TypePicker
            onPick={(t) => {
              setCaptureType(t);
              setStep("camera");
            }}
          />
        )}
        {!authLoading && user && step === "camera" && captureType && (
          <LiveGuide
            key={captureType.key}
            captureType={captureType}
            onCapture={submit}
            onGallery={onGallery}
            onBack={() => setStep("pick")}
          />
        )}
        {step === "processing" && (
          <ProcessingReceipt
            captureType={captureType}
            checks={checks}
            job={job}
            item={item}
            error={error}
            onAnother={startOver}
            onRetry={lastUpload.current ? () => submit(lastUpload.current.file, lastUpload.current.capturedChecks) : null}
          />
        )}
      </main>
    </div>
  );
}

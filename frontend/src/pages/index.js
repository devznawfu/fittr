import React, { useState } from "react";
import Link from "next/link";
import ZineShell from "../components/zine/ZineShell";
import Notice from "../components/zine/Notice";
import { useAuth } from "../hooks/useAuth";
import { describeSignInError } from "../lib/authErrors";

// Cover illustration (decoration): cap, tee, trousers, sneakers in line art.
function CoverArt() {
  const sneaker = (
    <>
      <path d="M6 30c0-8 5-14 12-14l16 2c8 1 14-6 20-10l10 3c6 8 16 11 26 14 4 1 6 4 6 8v5H6z" fill="#FFFFFF" stroke="#1C1A17" strokeWidth="1.8" />
      <path d="M6 38h88v5c0 3-2 5-5 5H11c-3 0-5-2-5-5z" fill="#D9432B" stroke="#1C1A17" strokeWidth="1.2" />
    </>
  );
  return (
    <div className="absolute left-0 top-0 w-[48%] h-full" aria-hidden="true">
      <svg className="absolute left-[28%] top-[4%]" width="70" height="42" viewBox="0 0 100 60">
        <path d="M18 40c0-18 14-30 32-30s32 12 32 30z" fill="#3B322C" stroke="#1C1A17" strokeWidth="1.6" />
        <path d="M12 40h80c0 6-6 10-14 10H12z" fill="#2A231F" stroke="#1C1A17" strokeWidth="1.6" />
      </svg>
      <svg className="absolute left-[12%] top-[15%]" width="128" height="128" viewBox="0 0 100 100">
        <path d="M34 8L10 22l8 18 10-5v57h44V35l10 5 8-18-24-14c-3 7-9 11-16 11s-13-4-16-11z" fill="#EDE3D3" stroke="#1C1A17" strokeWidth="1.4" />
      </svg>
      <svg className="absolute left-[26%] top-[44%]" width="84" height="164" viewBox="0 0 100 100" preserveAspectRatio="none">
        <path d="M28 4h44l5 92H57L50 34l-7 62H23z" fill="#46506A" stroke="#1C1A17" strokeWidth="1.3" vectorEffect="non-scaling-stroke" />
      </svg>
      <svg className="absolute left-[8%] bottom-[3%]" width="64" height="32" viewBox="0 0 100 50">
        {sneaker}
      </svg>
      <svg className="absolute left-[46%] bottom-[3%]" width="64" height="32" viewBox="0 0 100 50" style={{ transform: "scaleX(-1)" }}>
        {sneaker}
      </svg>
    </div>
  );
}

const COVER_LINES = [
  ["P. 06", "Shoot your clothes right"],
  ["P. 09", "Fits that know the weather"],
  ["P. 10", "Color theory, no homework"],
];

/** Landing + sign-in (Google only, CLAUDE.md section 3.1). /login renders this too. */
export default function LandingPage() {
  const { user, loading, signInWithGoogle } = useAuth();
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);

  const signIn = async () => {
    setError("");
    setStarting(true);
    try {
      await signInWithGoogle(); // the browser goes to Google next
    } catch (err) {
      setError(describeSignInError(err));
      setStarting(false);
    }
  };

  return (
    <ZineShell title="The closet zine" requireAuth={false} nav={false}>
      <div className="flex justify-between text-[11px] font-bold tracking-[0.04em]">
        <span>VOL. 1 — ISSUE #001</span>
        <span>FREE · EVERY DAY</span>
      </div>
      <h1 className="zine-display text-[116px] leading-[0.86] mt-1.5">fittr</h1>
      <p className="zine-note text-2xl mt-1">the closet zine that dresses you</p>

      <div className="zine-panel relative mt-3 h-[372px]">
        <span className="zine-tape" style={{ left: 16, top: -11 }} aria-hidden="true" />
        <span className="zine-tape zine-tape-r" style={{ right: 22, top: -9 }} aria-hidden="true" />
        <CoverArt />
        <ul className="absolute left-[50%] right-3 top-6 flex flex-col gap-4">
          {COVER_LINES.map(([page, line]) => (
            <li key={page}>
              <span className="block text-[10px] font-bold text-zine-tomato-text">{page}</span>
              <span className="block zine-display text-[21px] leading-[1.05]">{line}</span>
            </li>
          ))}
        </ul>
        <span className="absolute right-3.5 bottom-4">
          <span className="zine-seal" style={{ width: 74, height: 74, "--r": "3deg" }}>
            <span className="zine-seal-num text-[27px]">NEW!</span>
            <span className="zine-seal-cap">issue</span>
          </span>
        </span>
      </div>

      {user ? (
        <Link href="/dashboard" className="zine-btn zine-btn-primary zine-btn-lg w-full mt-5">
          Open today&apos;s fit →
        </Link>
      ) : (
        <button
          type="button"
          onClick={signIn}
          disabled={starting || loading}
          className="zine-btn zine-btn-primary zine-btn-lg w-full mt-5"
        >
          {starting ? "Opening Google..." : "Continue with Google →"}
        </button>
      )}
      <p className="text-[11px] text-zine-ink-muted mt-2.5 leading-snug">
        {user ? `Signed in as ${user.email}.` : "Google sign-in only. fittr never sees your password."}
      </p>
      {error && <Notice title="Sign-in didn't start">{error}</Notice>}

      <div className="flex items-end justify-between mt-8">
        <span className="zine-barcode w-36" aria-hidden="true" />
        <span className="text-[10px] font-bold">9 771 024 006 001</span>
      </div>
    </ZineShell>
  );
}

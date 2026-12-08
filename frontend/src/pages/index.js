import React, { useRef, useState } from "react";
import Link from "next/link";
import ZineShell from "../components/zine/ZineShell";
import Notice from "../components/zine/Notice";
import GoogleG from "../components/zine/GoogleG";
import Walkthrough from "../components/landing/Walkthrough";
import { useWalkthrough } from "../components/landing/useWalkthrough";
import { useAuth } from "../hooks/useAuth";
import { describeSignInError } from "../lib/authErrors";
import { COVER_LINES } from "../lib/walkthrough";

const STEPS = [
  ["01", "Snap", "Lay a piece flat. The camera guides you and takes the photo itself."],
  ["02", "Dress", "Every morning fittr picks an outfit from your clothes, for the weather."],
  ["03", "Learn", "Wear what you like. It learns your taste and your colors."],
];

/** Landing + sign-in (Google only, CLAUDE.md 3.1). /login renders this too. */
export default function LandingPage() {
  const { user, loading, signInWithGoogle } = useAuth();
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  const frameRef = useRef(null);
  const clock = useWalkthrough(frameRef);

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
    <ZineShell title="The closet zine" requireAuth={false} nav={false} full>
      <div className="lg:grid lg:grid-cols-[1.15fr_1fr] lg:gap-16 lg:items-center lg:min-h-[calc(100vh-7rem)]">
        <div>
          <div className="flex justify-between text-[11px] font-bold tracking-[0.04em]">
            <span>VOL. 1 — ISSUE #001</span>
            <span>FREE · EVERY DAY</span>
          </div>
          <h1 className="zine-display text-[116px] lg:text-[190px] leading-[0.86] mt-1.5">fittr</h1>
          <p className="zine-note text-2xl lg:text-4xl mt-1">the closet zine that dresses you</p>

          <ol className="mt-5 border-t-2 border-dashed border-zine-ink">
            {COVER_LINES.map((line) => (
              <li key={line.id} className="border-b-2 border-dashed border-zine-ink">
                <button
                  type="button"
                  onClick={() => clock.jump(line.scene)}
                  aria-current={!clock.still && clock.scene.line === line.id ? "step" : undefined}
                  className={`wt-cover-line zine-row w-full text-left flex items-baseline gap-3 min-h-[48px] py-2 ${
                    !clock.still && clock.scene.line === line.id ? "is-on" : ""
                  }`}
                >
                  <span className="text-[11px] font-bold text-zine-tomato-text w-10 shrink-0">{line.page}</span>
                  <span className="zine-display text-[22px] lg:text-[28px] leading-[1.05]">{line.text}</span>
                </button>
              </li>
            ))}
          </ol>

          {user ? (
            <Link href="/dashboard" className="zine-btn zine-btn-primary zine-btn-lg w-full lg:w-auto lg:px-10 mt-6">
              Open today&apos;s outfit →
            </Link>
          ) : (
            <button
              type="button"
              onClick={signIn}
              disabled={starting || loading}
              className="zine-btn zine-btn-primary zine-btn-lg w-full lg:w-auto lg:px-10 mt-6"
            >
              <GoogleG />
              {starting ? "Opening Google..." : "Continue with Google →"}
            </button>
          )}
          <p className="text-[11px] text-zine-ink-muted mt-2.5 leading-snug">
            {user ? `Signed in as ${user.email}.` : "Google sign-in only. fittr never sees your password."}
          </p>
          {error && <Notice title="Sign-in didn't start">{error}</Notice>}
        </div>

        <div className="mt-10 lg:mt-0">
          <Walkthrough clock={clock} frameRef={frameRef} />
        </div>
      </div>

      <section aria-labelledby="how-title" className="mt-14 border-t-2 border-zine-ink pt-4">
        <h2 id="how-title" className="text-xs font-bold uppercase tracking-[0.08em]">How it works</h2>
        <ol className="mt-3 grid gap-5 lg:grid-cols-3">
          {STEPS.map(([n, title, text]) => (
            <li key={n} className="border-t-2 border-dashed border-zine-ink pt-3">
              <span className="zine-display text-[28px] leading-none">{n} {title}</span>
              <p className="text-xs leading-relaxed mt-2">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <div className="flex items-end justify-between mt-10">
        <span className="zine-barcode w-36" aria-hidden="true" />
        <span className="text-[10px] font-bold">9 771 024 006 001</span>
      </div>
    </ZineShell>
  );
}

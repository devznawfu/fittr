import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import ZineShell, { Dateline } from "../components/zine/ZineShell";
import WeatherLocationSetting from "../components/WeatherLocationSetting";
import Notice from "../components/zine/Notice";
import { useAuth } from "../hooks/useAuth";
import { userApi } from "../lib/api";
import { setPref, usePrefs } from "../lib/prefs";
import { play } from "../lib/sound";

// How NEXT ISSUE on Today turns to the new cover (Phase 6). Three versions to
// try until the team picks one; then this picker goes away.
const COVER_FX = [
  { id: "turn", label: "Page turn", note: "the old cover turns away like a page" },
  { id: "print", label: "Print run", note: "the new cover feeds out of a copier" },
  { id: "paste", label: "Paste-up", note: "the pieces get pasted on one by one" },
];
import { issueDate } from "../lib/zine";

const TOGGLES = [
  { key: "fahrenheit", label: "Show °F instead of °C" },
  { key: "calm", label: "Calm mode (less grain, no tilt)" },
  { key: "buzz", label: "Buzz when the camera snaps" },
  { key: "sound", label: "Sounds (quiet; calm mode mutes them)" },
];

function initials(name) {
  return (name || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
}

function Row({ href, onClick, children, danger = false }) {
  const cls = `zine-row w-full flex justify-between items-center min-h-[44px] text-xs font-bold uppercase text-left ${
    danger ? "text-zine-tomato-text" : ""
  }`;
  const inner = (
    <>
      <span>{children}</span>
      <span aria-hidden="true">→</span>
    </>
  );
  return href ? (
    <Link href={href} className={cls}>
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cls}>
      {inner}
    </button>
  );
}

/** YOU: library card, weather city, display prefs, quiz, sign out, delete. */
function MemberPage() {
  const router = useRouter();
  const { user, updateUser, logout } = useAuth();
  const prefs = usePrefs();

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user?.name || "");
  const [deleteStep, setDeleteStep] = useState(0); // 0 hidden, 1 asking
  const [deleteText, setDeleteText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => setName(user?.name || ""), [user?.name]);

  // /account#weather (from "set your city" links) scrolls to the city search.
  useEffect(() => {
    if (window.location.hash === "#weather") document.getElementById("weather")?.scrollIntoView();
  }, []);

  const saveName = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = await userApi.updateMe({ name: name.trim() });
      updateUser(data.user);
      setEditing(false);
    } catch (err) {
      setError(err.message || "Couldn't save your name.");
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    await logout();
    router.push("/");
  };

  const deleteAccount = async () => {
    setBusy(true);
    setError("");
    try {
      await userApi.deleteAccount();
      await logout();
      router.push("/");
    } catch (err) {
      setError(err.message || "Couldn't delete the account.");
      setBusy(false);
    }
  };

  const sizes = user?.sizes || {};
  const card = (user?.id || "").replace(/-/g, "").slice(0, 6).toUpperCase();

  return (
    <>
      <Dateline left="Member page" right={issueDate(new Date())} />
      <h1 className="zine-display text-[54px] mt-1">You</h1>

      <section
        aria-label="Library card"
        className="zine-card zine-shadow zine-rot mt-2.5 p-3"
        style={{ "--r": "-1deg" }}
      >
        <div className="flex justify-between text-[10px] font-bold">
          <span>FITTR LIBRARY CARD</span>
          <span>NO. {card}</span>
        </div>
        <div className="flex gap-3 mt-2.5 items-center">
          <span
            className="w-[62px] h-[62px] shrink-0 border-2 border-zine-ink bg-zine-tomato flex items-center justify-center zine-display text-[28px] text-zine-card"
            style={{ backgroundImage: "radial-gradient(rgba(28,26,23,0.25) 1px, transparent 1.4px)", backgroundSize: "5px 5px" }}
            aria-hidden="true"
          >
            {initials(user?.name)}
          </span>
          <div className="min-w-0">
            {editing ? (
              <form onSubmit={saveName} className="flex gap-1.5">
                <label htmlFor="display-name" className="sr-only">
                  Display name
                </label>
                <input id="display-name" value={name} onChange={(e) => setName(e.target.value)} className="zine-input text-xs" maxLength={120} />
                <button type="submit" disabled={busy || !name.trim()} className="zine-btn zine-btn-ink px-2">
                  Save
                </button>
              </form>
            ) : (
              <p className="zine-display text-[26px] truncate">{user?.name || (user?.email || "").split("@")[0]}</p>
            )}
            <p className="text-[11px] mt-1 truncate">{user?.email}</p>
            <p className="inline-block mt-1 px-1.5 border-[1.5px] border-zine-cobalt text-zine-cobalt text-[10px] font-bold">
              SIGNED IN WITH GOOGLE
            </p>
          </div>
        </div>
        <div className="flex items-end justify-between mt-2">
          <span className="zine-barcode w-40 h-[18px]" aria-hidden="true" />
          {!editing && (
            <button type="button" onClick={() => setEditing(true)} className="min-h-[44px] px-1 text-[11px] underline">
              edit name
            </button>
          )}
        </div>
      </section>

      {error && <Notice title="That didn't work">{error}</Notice>}

      <WeatherLocationSetting />

      <section aria-label="Display" className="mt-4 border-t-[1.5px] border-dashed border-zine-ink">
        {TOGGLES.map((t) => (
          <div key={t.key} className="zine-row flex items-center justify-between min-h-[48px] text-xs gap-3">
            <span id={`pref-${t.key}`}>{t.label}</span>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(prefs[t.key])}
              aria-labelledby={`pref-${t.key}`}
              onClick={() => {
                setPref(t.key, !prefs[t.key]);
                if (t.key === "sound" && !prefs.sound) setTimeout(() => play("thud"), 0); // a sample
              }}
              className="zine-switch"
            >
              <span />
            </button>
          </div>
        ))}
      </section>

      <fieldset className="mt-4">
        <legend className="text-[11px] font-bold uppercase">Try the cover: how Next issue turns the page</legend>
        <div className="grid grid-cols-3 gap-2 mt-2" role="radiogroup" aria-label="Cover transition">
          {COVER_FX.map((f) => {
            const on = (prefs.issueFx || "turn") === f.id;
            return (
              <button
                key={f.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setPref("issueFx", f.id)}
                className={`min-h-[64px] px-2 py-1.5 text-left border-2 border-zine-ink ${on ? "bg-zine-ink text-zine-paper" : "border-dashed"}`}
              >
                <span className="block text-[11px] font-bold uppercase">
                  {on ? "✓ " : ""}
                  {f.label}
                </span>
                <span className="block zine-note text-[13px] leading-tight">{f.note}</span>
              </button>
            );
          })}
        </div>
        <p className="text-[10px] text-zine-ink-muted mt-1.5">Calm mode and your device&apos;s reduced-motion setting use a short fade instead.</p>
      </fieldset>

      <p className="text-[11px] mt-4 leading-relaxed">
        <b>STYLE:</b> {user?.style_preference || "not set"} · <b>SHAPE:</b> {user?.body_type || "not set"} · <b>SIZES:</b>{" "}
        {[sizes.tops, sizes.bottoms, sizes.shoes].filter(Boolean).join(" / ") || "not set"}
      </p>
      <div className="mt-1 border-t-[1.5px] border-dashed border-zine-ink">
        <Row href="/onboarding">Retake the style quiz</Row>
        <Row href="/history">Back issues</Row>
        <Row href="/analytics">Closet stats</Row>
        <Row href="/capsule">Capsule planner</Row>
        <Row onClick={signOut}>Sign out</Row>
        <Row onClick={() => setDeleteStep(1)} danger>
          Delete account and closet
        </Row>
      </div>

      {deleteStep === 1 && (
        <div className="mt-3 border-2 border-dashed border-zine-tomato p-3 text-xs space-y-2" role="alertdialog" aria-labelledby="del-title">
          <p id="del-title" className="font-bold">
            This deletes your account, every garment photo and tag, and all outfits. It can&apos;t be undone.
          </p>
          <label htmlFor="del-confirm" className="block">
            Type DELETE to confirm:
          </label>
          <input id="del-confirm" value={deleteText} onChange={(e) => setDeleteText(e.target.value)} className="zine-input" autoComplete="off" />
          <div className="flex gap-2">
            <button type="button" disabled={deleteText !== "DELETE" || busy} onClick={deleteAccount} className="zine-btn zine-btn-primary">
              {busy ? "Deleting..." : "Delete everything"}
            </button>
            <button
              type="button"
              onClick={() => {
                setDeleteStep(0);
                setDeleteText("");
              }}
              className="zine-btn zine-btn-paper"
            >
              Keep it
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export default function AccountPage() {
  const { user } = useAuth();
  return (
    <ZineShell title="You" authWhat="your member page">
      {user && <MemberPage />}
    </ZineShell>
  );
}

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import ZineShell, { Dateline } from "../components/zine/ZineShell";
import WeatherLocationSetting from "../components/WeatherLocationSetting";
import Notice from "../components/zine/Notice";
import Icon from "../components/zine/Icon";
import { useAuth } from "../hooks/useAuth";
import { userApi } from "../lib/api";
import { setPref, usePrefs } from "../lib/prefs";
import { play } from "../lib/sound";
import { issueDate } from "../lib/zine";

const TOGGLES = [
  { key: "fahrenheit", icon: "thermometer", label: "Show °F instead of °C" },
  { key: "calm", icon: "leaf", label: "Calm mode (less grain, no tilt)" },
  { key: "buzz", icon: "snap", label: "Buzz when the camera snaps" },
  { key: "sound", icon: "volume", label: "Sounds (quiet; calm mode mutes them)" },
];

function initials(name) {
  return (name || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
}

/** A small group heading on YOU (same look as the weather spot's). */
function GroupTitle({ id, children }) {
  return (
    <h2 id={id} className="text-[11px] font-bold uppercase mt-6 mb-1">
      {children}
    </h2>
  );
}

function Row({ href, onClick, icon, children, danger = false }) {
  const cls = `zine-row w-full flex justify-between items-center gap-3 min-h-[48px] text-xs font-bold uppercase text-left ${
    danger ? "text-zine-tomato-text" : ""
  }`;
  const inner = (
    <>
      <span className="flex items-center gap-3">
        <span className="zine-row-icon">
          <Icon name={icon} size={20} />
        </span>
        {children}
      </span>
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
        aria-label="Your profile"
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
        <dl className="grid grid-cols-3 gap-2 mt-3 pt-2 border-t-[1.5px] border-dashed border-zine-ink">
          {[
            ["Style", user?.style_preference],
            ["Shape", user?.body_type],
            ["Sizes", [sizes.tops, sizes.bottoms, sizes.shoes].filter(Boolean).join(" / ")],
          ].map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-[10px] font-bold uppercase">{label}</dt>
              <dd className="text-xs truncate">{value || "not set"}</dd>
            </div>
          ))}
        </dl>
        <div className="flex items-end justify-between mt-1">
          <span className="zine-barcode w-28 h-[18px] mb-3" aria-hidden="true" />
          <span className="flex gap-3">
            {!editing && (
              <button type="button" onClick={() => setEditing(true)} className="min-h-[44px] px-1 text-[11px] underline">
                edit name
              </button>
            )}
            <Link href="/onboarding" className="zine-link min-h-[44px] px-1 text-[11px] underline inline-flex items-center">
              retake style quiz
            </Link>
          </span>
        </div>
      </section>

      {error && <Notice title="That didn't work">{error}</Notice>}

      <WeatherLocationSetting />

      <section aria-labelledby="settings-title">
        <GroupTitle id="settings-title">Settings</GroupTitle>
        <div className="border-t-[1.5px] border-dashed border-zine-ink">
          {TOGGLES.map((t) => (
            <div key={t.key} className="zine-row flex items-center justify-between min-h-[48px] text-xs gap-3">
              <span className="flex items-center gap-3">
                <span className="zine-row-icon">
                  <Icon name={t.icon} size={20} />
                </span>
                <span id={`pref-${t.key}`}>{t.label}</span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(prefs[t.key])}
                aria-labelledby={`pref-${t.key}`}
                data-sound={t.key === "sound" ? "own" : undefined}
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
        </div>
      </section>

      <section aria-labelledby="more-title">
        <GroupTitle id="more-title">More</GroupTitle>
        <div className="border-t-[1.5px] border-dashed border-zine-ink">
          <Row href="/history" icon="history">Past outfits</Row>
          <Row href="/analytics" icon="chart">Closet stats</Row>
          <Row href="/capsule" icon="suitcase">Trip packing planner</Row>
          <Row
            icon="compass"
            onClick={() => {
              // Replays the newcomer tour (and the checklist, if hidden) on Today.
              setPref("tourDone", false);
              setPref("startHidden", false);
              router.push("/dashboard");
            }}
          >
            Show me around again
          </Row>
        </div>
      </section>

      <section aria-labelledby="account-title">
        <GroupTitle id="account-title">Account</GroupTitle>
        <div className="border-t-[1.5px] border-dashed border-zine-ink">
          <Row onClick={signOut} icon="exit">Sign out</Row>
          <Row onClick={() => setDeleteStep(1)} icon="trash" danger>
            Delete account and closet
          </Row>
        </div>
      </section>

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
    <ZineShell title="Me" authWhat="your profile">
      {user && <MemberPage />}
    </ZineShell>
  );
}

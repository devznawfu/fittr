import React from "react";
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { useAuth } from "../../hooks/useAuth";
import { usePrefs } from "../../lib/prefs";
import { useUiSounds } from "../../lib/uiSound";
import Icon from "./Icon";
import GoogleG from "./GoogleG";

// Bottom navigation: TODAY · CLOSET · + ADD · PLAN · ME (plain words, 2026-12-08).
// Each tab is an icon; its label slides out on hover or keyboard focus, and
// the current tab always shows its label (phones have no hover).
const TABS = [
  { href: "/dashboard", label: "Today", icon: "today", match: (p) => p === "/dashboard" || p === "/history" },
  { href: "/wardrobe", label: "Closet", icon: "closet", match: (p) => p.startsWith("/wardrobe") && p !== "/wardrobe/upload" },
  { href: "/wardrobe/upload", label: "Add", icon: "snap", snap: true, match: (p) => p === "/wardrobe/upload" },
  { href: "/roulette", label: "Plan", icon: "mix", match: (p) => p.startsWith("/roulette") || p.startsWith("/capsule") },
  { href: "/account", label: "Me", icon: "you", match: (p) => p === "/account" || p === "/analytics" },
];

function BottomNav() {
  const { pathname } = useRouter();
  return (
    <nav
      aria-label="Main"
      className="zine-nav fixed bottom-0 inset-x-0 z-40 bg-zine-ink pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="max-w-md mx-auto h-16 px-2 flex items-center justify-around text-[11px] font-bold tracking-[0.06em] uppercase">
        {TABS.map((tab) => {
          const active = tab.match(pathname);
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`zine-nav-tab ${tab.snap ? "is-snap" : ""} ${active ? "is-active" : ""}`}
              >
                <Icon name={tab.icon} />
                <span className="zine-nav-label">{tab.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function SignedOut({ what = "this page" }) {
  return (
    <section className="zine-card zine-shadow p-5 space-y-3 mt-6">
      <span className="zine-stamp text-lg">Signed out</span>
      <p className="text-sm leading-relaxed">
        Sign in with Google to see {what}. Your closet and outfits belong to your account.
      </p>
      <Link href="/login" className="zine-btn zine-btn-primary w-full">
        <GoogleG />
        Sign in with Google
      </Link>
    </section>
  );
}

/** Small "LEFT ........ RIGHT" line above a page title. */
export function Dateline({ left, right }) {
  return (
    <div className="flex items-center justify-between text-[11px] font-bold tracking-[0.04em] uppercase min-h-[24px]">
      <span>{left}</span>
      <span>{right}</span>
    </div>
  );
}

/**
 * Every Thrift Zine page: paper + grain, checkerboard strip, a phone-width
 * column, and the bottom nav. Pages that need an account get a clear
 * "signed out" card instead of half-loaded data.
 */
export default function ZineShell({ title, children, nav = true, requireAuth = true, wide = false, full = false, authWhat }) {
  const { user, loading } = useAuth();
  const { calm } = usePrefs();
  const { pathname } = useRouter();
  useUiSounds(); // hover and press sounds for every tappable thing

  let body = children;
  if (requireAuth && loading) {
    body = <p className="zine-note text-lg text-zine-ink-muted mt-6">checking who you are...</p>;
  } else if (requireAuth && !user) {
    body = <SignedOut what={authWhat} />;
  }

  // On a computer the app's phone column becomes a sheet of paper on a
  // cutting-mat desk, with the page's name printed big and faint in the
  // margins (decoration only; phones and the full-width landing are unchanged).
  const desk = !full;
  return (
    <div
      className={`zine zine-grain min-h-screen ${calm ? "zine-calm" : ""} ${desk ? "zine-desk" : ""} ${wide ? "is-wide" : ""}`}
    >
      <Head>
        <title>{title ? `${title} · fittr` : "fittr"}</title>
      </Head>
      <div className="zine-checker" aria-hidden="true" />
      {desk && (
        <>
          <div className="zine-desk-side is-left" aria-hidden="true">
            <span className="zine-desk-word">{title || "fittr"}</span>
          </div>
          <div className="zine-desk-side is-right" aria-hidden="true">
            <span className="zine-desk-note">fittr · the closet zine · vol. 1</span>
            <span className="zine-desk-barcode" />
          </div>
        </>
      )}
      {/* Keyed on the route so each new page plays the short enter motion
          (CSS only; off with reduced motion, shorter in calm mode). */}
      <main
        key={pathname}
        className={`zine-enter mx-auto px-[18px] pt-6 ${nav ? "pb-28" : "pb-10"} ${
          full ? "max-w-md lg:max-w-[1150px]" : wide ? "max-w-md md:max-w-3xl" : "max-w-md"
        } ${desk ? `zine-sheet ${nav ? "has-nav" : ""}` : ""}`}
      >
        {desk && (
          <>
            <span className="zine-tape zine-sheet-tape is-left" aria-hidden="true" />
            <span className="zine-tape zine-sheet-tape is-right" aria-hidden="true" />
          </>
        )}
        {body}
      </main>
      {nav && user && <BottomNav />}
    </div>
  );
}

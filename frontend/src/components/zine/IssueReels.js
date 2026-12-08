import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Cutout from "./Cutout";
import { useMotion } from "../../lib/motion";
import { play } from "../../lib/sound";
import { displayName } from "../../lib/zine";
import { buildReels, easeOut, payLine, spinSteps, stopTimes, wrap } from "../../lib/reels";

// Row heights match the flat-lay board (one scale for the whole look), and
// each row tucks a little under the one above, so the pay line still reads
// as a body head to toe.
const ROW = {
  accessory: { h: 58, tuck: 0 },
  outerwear: { h: 150, tuck: 6 },
  top: { h: 172, tuck: 10 },
  bottom: { h: 232, tuck: 26 },
  footwear: { h: 78, tuck: 22 },
};
const SNAP_MS = 220;

function isShorts(item) {
  return (item?.subcategory || "").trim().toLowerCase() === "shorts" || item?.capture_type === "shorts";
}

function LockIcon({ locked }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="square">
      <rect x="5" y="11" width="14" height="10" fill={locked ? "currentColor" : "none"} />
      <path d={locked ? "M8 11V7a4 4 0 0 1 8 0v4" : "M8 11V7a4 4 0 0 1 7.5-2"} />
    </svg>
  );
}

function Reel({ reel, pos, row, index, locked, lockedItem, onNudge, onDragTo, onLock, interactive }) {
  const ref = useRef(null);
  const drag = useRef(null);
  const len = reel.items.length;
  const spacing = Math.round(row.h * 0.92);

  // Pieces around the pay line: the centre one full size, neighbours smaller
  // and faded, sliding with the reel's position.
  const base = Math.floor(pos);
  const slots = [];
  if (locked) {
    slots.push({ item: lockedItem, offset: 0, key: "locked" });
  } else if (len) {
    const reach = len > 1 ? 2 : 0;
    for (let k = -reach; k <= reach + 1; k += 1) {
      const i = base + k;
      slots.push({ item: reel.items[wrap(i, len)], offset: i - pos, key: `${i}` });
    }
  }
  const centre = locked ? lockedItem : reel.items[wrap(Math.round(pos), len)];

  const onPointerDown = (e) => {
    if (!interactive || locked || len < 2) return;
    drag.current = { x: e.clientX, pos, t: performance.now(), lastX: e.clientX, lastT: performance.now(), moved: false };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (Math.abs(dx) > 4) d.moved = true;
    d.v = (e.clientX - d.lastX) / Math.max(1, performance.now() - d.lastT);
    d.lastX = e.clientX;
    d.lastT = performance.now();
    onDragTo(reel.slot, d.pos - dx / spacing, false);
  };
  const onPointerUp = (e) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (!d.moved) {
      // A tap on a faded neighbour brings that piece to the pay line.
      const box = ref.current?.getBoundingClientRect();
      if (box) {
        const fromCentre = e.clientX - (box.left + box.width / 2);
        if (Math.abs(fromCentre) > spacing * 0.45) onNudge(reel.slot, fromCentre > 0 ? 1 : -1);
      }
      return;
    }
    // A flick carries on a little, then snaps to the nearest piece.
    const carry = Math.max(-2, Math.min(2, -(d.v || 0) * 3));
    onDragTo(reel.slot, Math.round(d.pos - dx / spacing + carry), true);
  };

  return (
    <div
      ref={ref}
      className={`zine-reel relative ${locked ? "is-locked" : ""}`}
      style={{ height: row.h, marginTop: index === 0 ? 0 : -row.tuck, zIndex: 20 - index }}
      role="group"
      aria-roledescription="reel"
      aria-label={`${reel.slot}: ${centre ? displayName(centre) : "empty"}${locked ? ", kept" : ""}`}
      tabIndex={interactive ? 0 : -1}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") { e.preventDefault(); onNudge(reel.slot, -1); }
        if (e.key === "ArrowRight") { e.preventDefault(); onNudge(reel.slot, 1); }
      }}
    >
      <div
        className="absolute inset-0 touch-pan-y select-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {slots.map(({ item, offset, key }) => {
          const far = Math.min(1, Math.abs(offset));
          const shorts = isShorts(item);
          return (
            <span
              key={key}
              className="zine-reel-piece absolute top-0 bottom-0 left-1/2 flex justify-center pointer-events-none"
              style={{
                width: spacing,
                marginLeft: -spacing / 2,
                alignItems: shorts ? "flex-start" : "center",
                transform: `translateX(${offset * spacing}px) scale(${1 - 0.3 * far})`,
                opacity: 1 - 0.72 * far,
                filter: far > 0.5 ? "grayscale(0.6)" : "none",
              }}
              aria-hidden="true"
            >
              <Cutout item={item} label="" maxHeight={shorts ? Math.round(row.h / 2) : row.h} className={shorts ? "" : "h-full"} />
            </span>
          );
        })}
      </div>

      <span className="absolute left-0 top-1/2 -translate-y-1/2 z-10 pointer-events-none max-w-[34%]">
        <span className="zine-label text-[9px] font-bold tracking-[0.08em]">{String(index + 1).padStart(2, "0")}</span>
        {centre && <span className="zine-label zine-note text-[14px] leading-[1.1] block">{displayName(centre)}</span>}
      </span>

      {interactive && (
        <>
          <button
            type="button"
            className={`zine-reel-lock ${locked ? "is-on" : ""}`}
            onClick={() => onLock(reel.slot, centre)}
            data-tour="lock"
            aria-pressed={locked}
            aria-label={locked ? `Unlock ${reel.slot}` : `Keep this ${reel.slot} when you change the rest`}
          >
            <LockIcon locked={locked} />
          </button>
        </>
      )}
    </div>
  );
}

/**
 * The issue reels: the outfit as slot-machine reels of your own
 * clothes, one per body part. The pay line (each reel's centre) is the look.
 * A new outfit spins every unlocked reel; they stop head to toe on the
 * engine's picks inside 900 ms. Swipe, drag or use the arrows to change a
 * piece; the lock keeps a piece through the next spin.
 *
 * With the engine's `order` each reel runs best swap first, so the next piece
 * along is the next-best choice. Locks go to the engine on the next spin.
 */
export default function IssueReels({ outfit, closet, order, locks, onLock, onLineChange, interactive = true }) {
  const { level, sound } = useMotion();
  const reels = useMemo(() => buildReels(outfit, closet, order), [outfit, closet, order]);
  const [pos, setPos] = useState(() => Object.fromEntries(reels.map((r) => [r.slot, r.pick])));
  const posRef = useRef(pos);
  posRef.current = pos;
  const anim = useRef(null);
  const moving = useRef(false); // a spin or snap is running: don't report the line yet
  const lastOutfit = useRef(outfit?.id);
  const report = useRef(onLineChange);
  report.current = onLineChange;

  const animate = useCallback(
    (plans, { ticks = false, onDone } = {}) => {
      // plans: [{ slot, from, to, ms }]
      cancelAnimationFrame(anim.current);
      const targets = Object.fromEntries(plans.map((x) => [x.slot, x.to]));
      const finish = () => {
        moving.current = false;
        posRef.current = { ...posRef.current, ...targets };
        report.current?.(payLine(reels, { ...posRef.current, ...targets }, locks));
        onDone?.();
      };
      if (level === "none" || !plans.length) {
        setPos((p) => ({ ...p, ...targets }));
        finish();
        return;
      }
      moving.current = true;
      const start = performance.now();
      const longest = Math.max(...plans.map((x) => x.ms));
      let lastTick = 0;
      let lastSum = null;
      const stopped = new Set();
      const frame = (now) => {
        const next = {};
        let sum = 0;
        plans.forEach((x) => {
          const t = (now - start) / x.ms;
          const value = x.from + (x.to - x.from) * easeOut(t);
          next[x.slot] = t >= 1 ? x.to : value;
          sum += Math.floor(next[x.slot]);
          if (t >= 1 && !stopped.has(x.slot)) stopped.add(x.slot);
        });
        if (ticks && sound && lastSum !== null && sum !== lastSum && now - lastTick > 40) {
          play("tick");
          lastTick = now;
        }
        lastSum = sum;
        setPos((p) => ({ ...p, ...next }));
        if (now - start < longest) anim.current = requestAnimationFrame(frame);
        else finish();
      };
      anim.current = requestAnimationFrame(frame);
    },
    [level, sound, reels, locks]
  );

  // A new outfit: spin each unlocked reel forward onto the engine's pick.
  useEffect(() => {
    if (!outfit || outfit.id === lastOutfit.current) return;
    lastOutfit.current = outfit.id;
    const times = stopTimes(reels.length, level === "calm" ? 160 : 480, level === "calm" ? 260 : 880);
    const plans = [];
    reels.forEach((reel, i) => {
      if (locks[reel.slot]) return;
      const from = Math.round(posRef.current[reel.slot] ?? reel.pick);
      const loops = level === "full" ? 1 : 0;
      const steps = level === "full" ? spinSteps(reel.items.length, wrap(from, reel.items.length), reel.pick, loops) : wrap(reel.pick - from, reel.items.length);
      plans.push({ slot: reel.slot, from, to: from + steps, ms: times[i] });
    });
    animate(plans, { ticks: level === "full", onDone: () => level === "full" && sound && play("thud") });
  }, [outfit, reels, locks, level, sound, animate]);

  // Report the pay line on first show and when a lock changes; spins and
  // snaps report when they stop (finish above), never mid-way.
  useEffect(() => {
    if (!moving.current) report.current?.(payLine(reels, posRef.current, locks));
  }, [reels, locks]);

  const nudge = (slot, dir) => {
    const from = Math.round(posRef.current[slot]);
    animate([{ slot, from, to: from + dir, ms: SNAP_MS }], { ticks: true });
  };
  const dragTo = (slot, value, release) => {
    if (!release) {
      cancelAnimationFrame(anim.current);
      moving.current = true;
      setPos((p) => ({ ...p, [slot]: value }));
      return;
    }
    animate([{ slot, from: posRef.current[slot], to: value, ms: SNAP_MS }], { ticks: true });
  };

  if (!reels.length) return null;
  return (
    <div className="zine-reels relative mt-1" aria-label="Outfit reels, head to toe" data-tour="reels">
      <div className="zine-payline" aria-hidden="true" />
      {reels.map((reel, i) => (
        <Reel
          key={reel.slot}
          reel={reel}
          pos={pos[reel.slot] ?? reel.pick}
          row={ROW[reel.slot]}
          index={i}
          locked={Boolean(locks[reel.slot])}
          lockedItem={locks[reel.slot]}
          onNudge={nudge}
          onDragTo={dragTo}
          onLock={onLock}
          interactive={interactive}
        />
      ))}
    </div>
  );
}

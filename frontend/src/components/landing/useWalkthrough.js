import { useCallback, useEffect, useRef, useState } from "react";
import { useMotion } from "../../lib/motion";
import { sceneAt, startOf, wrap } from "../../lib/walkthrough";

/**
 * The walkthrough's clock. It runs only while playing, on screen and in a
 * visible tab. Reduced motion stops it for good (`still`); calm mode still
 * plays it, with short moves (CLAUDE.md 3: calm turns motion down, not off).
 */
export function useWalkthrough(ref) {
  const { level } = useMotion();
  const still = level === "none";
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [onScreen, setOnScreen] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);
  const tRef = useRef(0);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return undefined;
    const io = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, still]);

  useEffect(() => {
    const update = () => setTabVisible(!document.hidden);
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  const running = playing && onScreen && tabVisible && !still;
  useEffect(() => {
    if (!running) return undefined;
    let raf;
    let last = performance.now();
    const tick = (now) => {
      tRef.current = wrap(tRef.current + (now - last));
      last = now;
      setT(tRef.current);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running]);

  const jump = useCallback((sceneId) => {
    tRef.current = startOf(sceneId);
    setT(tRef.current);
    setPlaying(true);
  }, []);

  return { t, scene: sceneAt(t), playing, setPlaying, jump, still, calm: level === "calm" };
}

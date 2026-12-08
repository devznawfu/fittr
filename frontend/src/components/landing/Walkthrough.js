import React from "react";
import SnapScene from "./scenes/SnapScene";
import TagScene from "./scenes/TagScene";
import TodayScene from "./scenes/TodayScene";
import WearScene from "./scenes/WearScene";
import { SCENES, progressIn } from "../../lib/walkthrough";

// The landing walkthrough (openspec/changes/landing-desktop). On wide
// screens it plays inside a taped-on phone; on phones, in a plain panel.
// Reduced motion: the four scenes as a still strip. Calm mode plays it with
// short moves (globals.css, .zine-calm .wt-*).
const VIEW = { snap: SnapScene, tag: TagScene, today: TodayScene, wear: WearScene };

function StillStrip() {
  return (
    <figure aria-label="How fittr works, in four steps" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {SCENES.map((s, i) => {
        const View = VIEW[s.id];
        return (
          <div key={s.id}>
            <div className="wt-still relative overflow-hidden border-2 border-zine-ink">
              <View p={1} />
            </div>
            <p className="text-[10px] font-bold uppercase tracking-[0.1em] mt-1.5">
              {i + 1} · {s.title}
            </p>
            <p className="zine-note text-[15px] leading-snug">{s.caption}</p>
          </div>
        );
      })}
    </figure>
  );
}

export default function Walkthrough({ clock, frameRef }) {
  const { t, scene, playing, setPlaying, still, calm } = clock;
  if (still) return <StillStrip />;
  const View = VIEW[scene.id];
  const number = SCENES.indexOf(scene) + 1;
  return (
    <figure ref={frameRef} className="wt relative mx-auto" aria-label="How fittr works, a short looping demo">
      <span className="zine-tape hidden lg:block" style={{ left: 30, top: -10 }} aria-hidden="true" />
      <span className="wt-backdrop hidden lg:block" aria-hidden="true" />
      <div className="wt-phone relative">
        <div className="wt-screen relative overflow-hidden">
          <View key={scene.id} p={progressIn(t)} calm={calm} />
        </div>
      </div>
      <figcaption className="mt-3 flex items-start gap-3">
        <button
          type="button"
          onClick={() => setPlaying(!playing)}
          aria-pressed={!playing}
          aria-label={playing ? "Pause the demo" : "Play the demo"}
          className="zine-btn zine-btn-paper shrink-0 w-11 h-11 px-0"
        >
          <span aria-hidden="true">{playing ? "❚❚" : "▶"}</span>
        </button>
        <span>
          <b className="block text-[10px] uppercase tracking-[0.1em]">
            {number} / {SCENES.length} · {scene.title}
          </b>
          <span className="zine-note text-[17px] leading-snug">{scene.caption}</span>
        </span>
      </figcaption>
    </figure>
  );
}

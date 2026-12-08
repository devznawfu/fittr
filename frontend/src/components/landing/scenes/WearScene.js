import React from "react";
import { Seal } from "../../zine/Stamps";
import { LOOK } from "../../../lib/walkthrough";

// A tap on Wear this, and the YES! stamp lands.
export default function WearScene({ p }) {
  return (
    <div className="absolute inset-0 bg-zine-card">
      <div className="mt-5 flex flex-col items-center gap-1 opacity-60">
        {LOOK.map((piece) => (
          // eslint-disable-next-line @next/next/no-img-element -- small static file
          <img key={piece.slot} src={piece.src} alt="" className="object-contain" style={{ height: piece.h }} />
        ))}
      </div>
      {p >= 0.4 && (
        <span className="fx-stamp absolute left-1/2 top-[34%] -translate-x-1/2">
          <Seal big="YES!" caption="logged" size={96} />
        </span>
      )}
      <span className={`zine-btn zine-btn-primary absolute left-4 right-4 bottom-4 ${p >= 0.25 && p < 0.4 ? "wt-pressed" : ""}`}>
        Wear this →
      </span>
    </div>
  );
}

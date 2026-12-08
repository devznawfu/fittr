import React from "react";
import LookStack from "../LookStack";
import { Seal } from "../../zine/Stamps";

// A tap on Wear this, and the YES! stamp lands on the look.
export default function WearScene({ p }) {
  return (
    <div className="wt-paper absolute inset-0 flex flex-col px-4 pt-4 pb-4">
      <div className="relative flex-1 min-h-0">
        <LookStack className="opacity-60" />
        {p >= 0.4 && (
          <span className="fx-stamp absolute left-1/2 top-[38%] -translate-x-1/2 -translate-y-1/2 z-10">
            <Seal big="YES!" caption="logged" size={96} />
          </span>
        )}
      </div>
      <span className={`zine-btn zine-btn-primary mt-3 ${p >= 0.25 && p < 0.4 ? "wt-pressed" : ""}`}>
        Wear this →
      </span>
    </div>
  );
}

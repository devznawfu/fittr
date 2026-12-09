import React from "react";
import Link from "next/link";

/**
 * The first card on the rack: a blank polaroid with a big plus that opens the
 * camera (on the open tab's type when there is one). Dashed edge so it reads
 * as a slot to fill, not a garment.
 */
export default function AddPieceTile({ href }) {
  return (
    <Link href={href} className="zine-polaroid zine-add-tile">
      <span className="zine-polaroid-img zine-add-tile-img h-36" aria-hidden="true">
        <span className="zine-add-plus" />
      </span>
      <span className="block zine-display text-lg mt-1.5 leading-tight">+ Add a piece</span>
      <span className="block text-[10px] font-bold">Opens the camera</span>
    </Link>
  );
}

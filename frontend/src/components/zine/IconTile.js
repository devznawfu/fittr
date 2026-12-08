import React from "react";
import Link from "next/link";
import Icon from "./Icon";

/**
 * A square icon link with its plain-word label underneath (CLAUDE.md 3:
 * every control says what it does). `badge` is an optional count in the
 * corner, e.g. pieces to check; `label` is what screen readers hear, so it
 * carries the count in words too.
 */
export default function IconTile({ href, icon, caption, label, badge = 0 }) {
  return (
    <Link href={href} aria-label={label || caption} className="zine-icon-tile">
      <span className="zine-icon-tile-box">
        <Icon name={icon} size={28} />
        {badge > 0 && (
          <span className="zine-icon-tile-badge" aria-hidden="true">
            {badge > 99 ? "99+" : badge}
          </span>
        )}
      </span>
      <span className="zine-icon-tile-caption" aria-hidden="true">
        {caption}
      </span>
    </Link>
  );
}

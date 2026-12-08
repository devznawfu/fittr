# Design notes

Reference: canvas "fittr: 3 design directions", page "Thrift Zine · full
suite" (12 mobile screens, 390 px wide).

## Structure
- `components/zine/ZineShell.js`: wraps every page. Pages render their
  content only when signed in, so no API call runs without a user.
- `components/zine/OutfitStack.js`: head-to-toe board. Each slot has a maximum
  cut-out height (cap small, bottoms longest) so the stack reads as a body.
  `OutfitThumb` is the small version for lists.
- `components/zine/Stamps.js`: score seal, status stamp, score receipt.
- `lib/zine.js`: pure helpers (order, labels, receipt rows, dates), tested by
  `npm test`. `lib/prefs.js`: localStorage display preferences.

## Decisions where the canvas and the real system differ
| Canvas | Built | Why |
|---|---|---|
| Style quiz: "pick up to two" vibes | Pick one of the six CV style tags | `users.style_preference` is one value; the cold-start tiebreak compares it with `items.style_tags` |
| Mix "scenes" | Same five scenes, saved as the outfit's occasion | The engine scores weather, color and taste; occasion is a label |
| Stamps tilted 10-14 degrees | 3 degrees at most | CLAUDE.md section 3 item 5 caps tilt at 3 degrees |
| Score receipt from mock numbers | Stored `outfits.metrics` | The breakdown used to exist only in the `/generate` response, so a reload lost it |
| "Disconnect Google & sign out" | "Sign out" + "Delete account and closet" | Sign-out revokes our refresh token; it does not revoke Google's grant, so the label says what really happens |
| Today shows a fit immediately | Today's latest fit, else one tap mixes it | Auto-generating on every visit would fill history and skew the recently-shown penalty |
| Illustrated garments | Real cut-outs (`processed_image_url`) | Section 3 item 5: each piece is the item's real cut-out. The landing cover keeps line art (decoration) |

## Accessibility kept
4.5:1 text (small tomato text uses #A8321E, white-on-tomato buttons #C23A24),
44 px targets, status never color-only (stamp words, check marks, "CHECK ME?"
text), `aria-pressed` / `role="switch"` on toggles, calm mode also follows
`prefers-reduced-motion`.

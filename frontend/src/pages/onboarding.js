import React, { useEffect, useState } from "react";
import { useRouter } from "next/router";
import ZineShell, { Dateline } from "../components/zine/ZineShell";
import Notice from "../components/zine/Notice";
import { useAuth } from "../hooks/useAuth";
import { userApi } from "../lib/api";

// style_preference values are the ones the CV pipeline tags (section 7.3),
// so the cold-start tiebreak can match them.
const VIBES = [
  { id: "minimalist", label: "Minimal", ex: "plain tees, clean lines" },
  { id: "casual", label: "Casual", ex: "denim, cotton tees, easy sneakers" },
  { id: "smart-casual", label: "Smart", ex: "collars, chinos, loafers" },
  { id: "streetwear", label: "Street", ex: "big hoodies, loud kicks" },
  { id: "classic", label: "Classic", ex: "blazers, crisp shirts, boots" },
  { id: "vintage", label: "Vintage", ex: "thrifted, a bit worn in" },
];

const SHAPES = [
  { id: "rectangle", label: "Straight", ex: "shoulders, waist, hips about even" },
  { id: "athletic", label: "V-taper", ex: "broad shoulders, narrow waist" },
  { id: "pear", label: "Pear", ex: "hips wider than shoulders" },
  { id: "hourglass", label: "Hourglass", ex: "even top and bottom, defined waist" },
  { id: "inverted-triangle", label: "Inverted", ex: "strong shoulders, slim hips" },
  { id: "relaxed", label: "Relaxed", ex: "softer shape, comfort first" },
];

const SIZES = [
  { key: "tops", label: "Tops", options: ["XS", "S", "M", "L", "XL", "XXL"] },
  { key: "bottoms", label: "Waist (in)", options: ["26", "28", "30", "32", "34", "36", "38"] },
  { key: "shoes", label: "Shoes (US)", options: ["5", "6", "7", "8", "9", "10", "11", "12"] },
];

function PickList({ options, value, onPick, name }) {
  return (
    <ul className="mt-3 border-t-2 border-zine-ink" role="radiogroup" aria-label={name}>
      {options.map((o) => {
        const on = value === o.id;
        return (
          <li key={o.id}>
            <button
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onPick(o.id)}
              className={`w-full min-h-[56px] flex items-center gap-3 px-2.5 zine-row text-left ${on ? "bg-zine-mustard" : ""}`}
            >
              <span className="w-6 h-6 shrink-0 border-2 border-zine-ink bg-zine-card flex items-center justify-center zine-display text-lg">
                {on ? "X" : ""}
              </span>
              <span className="zine-display text-[23px] shrink-0">{o.label}</span>
              <span className="zine-note text-[15px] text-zine-ink-muted truncate">{o.ex}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Quiz() {
  const router = useRouter();
  const { user, updateUser } = useAuth();
  const [page, setPage] = useState(1);
  const [style, setStyle] = useState("casual");
  const [shape, setShape] = useState("rectangle");
  const [sizes, setSizes] = useState({ tops: "M", bottoms: "32", shoes: "9" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Retaking the quiz starts from your current answers.
  useEffect(() => {
    if (!user) return;
    if (user.style_preference) setStyle(user.style_preference);
    if (user.body_type) setShape(user.body_type);
    if (user.sizes && Object.keys(user.sizes).length) setSizes((s) => ({ ...s, ...user.sizes }));
  }, [user]);

  const finish = async () => {
    setSaving(true);
    setError("");
    try {
      const data = await userApi.saveOnboarding({ body_type: shape, style_preference: style, sizes });
      if (data.user) updateUser(data.user);
      router.push("/dashboard");
    } catch (err) {
      setError(err.message || "Couldn't save your answers.");
      setSaving(false);
    }
  };

  const titles = {
    1: ["What's your", "vibe?", "Pick one. fittr uses it to break ties while it learns your taste."],
    2: ["What's your", "shape?", "Just a starting point. Change it anytime."],
    3: ["Your", "sizes", "Saved on your profile. Tap to change."],
  };
  const [lead, accent, sub] = titles[page];

  return (
    <div className="flex flex-col min-h-[calc(100vh-7rem)]">
      <Dateline
        left={
          page > 1 ? (
            <button type="button" onClick={() => setPage(page - 1)} className="min-h-[44px] uppercase">
              ← Back
            </button>
          ) : (
            "Style quiz"
          )
        }
        right={`Quiz · page ${page} of 3`}
      />
      <h1 className="zine-display text-[54px] mt-3">
        {lead} <span className="text-zine-tomato">{accent}</span>
      </h1>
      <p className="zine-note text-[19px] mt-1.5">{sub}</p>

      {page === 1 && <PickList name="Style" options={VIBES} value={style} onPick={setStyle} />}
      {page === 2 && <PickList name="Shape" options={SHAPES} value={shape} onPick={setShape} />}
      {page === 3 && (
        <div className="mt-3 space-y-4">
          {SIZES.map((group) => (
            <fieldset key={group.key}>
              <legend className="text-[11px] font-bold uppercase">{group.label}</legend>
              <div className="flex flex-wrap gap-2 mt-2">
                {group.options.map((opt) => {
                  const on = sizes[group.key] === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setSizes((s) => ({ ...s, [group.key]: opt }))}
                      className={`min-w-[48px] min-h-[44px] px-2 border-2 border-zine-ink zine-display text-lg ${
                        on ? "bg-zine-ink text-zine-paper" : "bg-zine-paper-light"
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ))}
        </div>
      )}

      {error && <Notice title="Not saved">{error}</Notice>}

      <div className="flex-grow min-h-6" />
      {page < 3 ? (
        <button type="button" onClick={() => setPage(page + 1)} className="zine-btn zine-btn-primary zine-btn-lg w-full mt-6">
          Next page →
        </button>
      ) : (
        <button type="button" onClick={finish} disabled={saving} className="zine-btn zine-btn-primary zine-btn-lg w-full mt-6">
          {saving ? "Saving..." : "Open my closet →"}
        </button>
      )}
    </div>
  );
}

export default function OnboardingPage() {
  const { user } = useAuth();
  return (
    <ZineShell title="Style quiz" nav={false} authWhat="the style quiz">
      {user && <Quiz />}
    </ZineShell>
  );
}

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import ZineShell, { Dateline } from "../../../components/zine/ZineShell";
import Cutout from "../../../components/zine/Cutout";
import Notice from "../../../components/zine/Notice";
import { useAuth } from "../../../hooks/useAuth";
import { itemsApi } from "../../../lib/api";
import { useTemp } from "../../../lib/prefs";
import { CATEGORY_LABEL, COLOR_HEX, PALETTE, displayName } from "../../../lib/zine";

const CATEGORIES = ["upperwear", "outerwear", "lowerwear", "footwear", "accessories"];
// The style tags the CV pipeline writes (CLAUDE.md section 7.3).
const STYLE_TAGS = ["minimalist", "casual", "smart-casual", "streetwear", "classic", "vintage"];

const BACKEND = {
  "sam2+openfashionclip": "SAM2 cut-out + OpenFashionCLIP tags",
  heuristic: "the stand-in (the AI models weren't running)",
};

function Swatch({ color }) {
  return (
    <span
      className="inline-block w-3 h-3 border border-zine-ink align-[-1px]"
      style={{ background: COLOR_HEX[color] || "transparent" }}
      aria-hidden="true"
    />
  );
}

function ItemSheet({ id }) {
  const router = useRouter();
  const temp = useTemp();
  const [item, setItem] = useState(null);
  const [form, setForm] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    itemsApi
      .getItem(id)
      .then(({ item: it }) => {
        setItem(it);
        setForm({
          name: displayName(it),
          category: it.category || "upperwear",
          subcategory: it.subcategory || "",
          color: it.color || "",
          style_tags: it.style_tags || [],
        });
      })
      .catch((err) => setLoadError(err.status === 404 ? "This piece isn't in your closet." : err.message));
  }, [id]);

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const toggleTag = (tag) =>
    set("style_tags", form.style_tags.includes(tag) ? form.style_tags.filter((t) => t !== tag) : [...form.style_tags, tag]);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      // Saving confirms the tags, so the review dot goes away (CLAUDE.md 3.2).
      const { item: updated } = await itemsApi.updateItem(id, { ...form, needs_review: false });
      setItem(updated);
      setMessage("Tags saved. The weather range follows the type you picked.");
    } catch (err) {
      setError(err.message || "Couldn't save the tags.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    setError("");
    try {
      await itemsApi.deleteItem(id);
      router.push("/wardrobe");
    } catch (err) {
      setError(err.message || "Couldn't remove it.");
    }
  };

  if (loadError) {
    return (
      <Notice title="Piece not found" action={<Link href="/wardrobe" className="zine-btn zine-btn-paper">Back to your closet</Link>}>
        {loadError}
      </Notice>
    );
  }
  if (!item || !form) return <p className="zine-note text-lg text-zine-ink-muted">pulling the tag...</p>;

  const ws = item.weather_suitability || {};
  const goodFor =
    typeof ws.min_temp === "number" && typeof ws.max_temp === "number"
      ? `${temp(ws.min_temp)}–${temp(ws.max_temp)} · ${ws.rain_safe ? "rain-safe" : "not rain-safe"}`
      : "not set";
  const lastWorn = item.last_worn_at ? new Date(item.last_worn_at).toLocaleDateString([], { month: "short", day: "numeric" }) : null;

  return (
    <form onSubmit={save}>
      <Dateline
        left={
          <Link href="/wardrobe" className="min-h-[44px] inline-flex items-center">
            ← Your closet
          </Link>
        }
        right={`Item #${item.id.slice(0, 4).toUpperCase()}`}
      />

      <div className="zine-polaroid zine-rot mx-5 mt-4 p-2.5" style={{ "--r": "-1.5deg" }}>
        <span className="zine-tape" style={{ left: "50%", marginLeft: -32, top: -11 }} aria-hidden="true" />
        <span className="zine-polaroid-img h-52" style={{ backgroundColor: "#DCE0D0" }}>
          <Cutout item={item} maxHeight={196} className="p-1" />
        </span>
        <label htmlFor="item-name" className="sr-only">
          Name
        </label>
        <input
          id="item-name"
          value={form.name}
          onChange={(e) => set("name", e.target.value)}
          className="w-full mt-1 bg-transparent zine-note text-2xl border-b border-dashed border-zine-ink/40 focus:outline-none focus:border-zine-ink min-h-[44px]"
        />
      </div>

      {item.status === "processing" && (
        <p className="mt-4 px-2.5 py-2 bg-zine-mustard border-2 border-zine-ink text-xs leading-snug">
          ● Still being tagged. It joins your outfits when it&apos;s done.
        </p>
      )}
      {item.status === "failed" && (
        <p className="mt-4 px-2.5 py-2 bg-zine-mustard border-2 border-zine-ink text-xs leading-snug">
          ● This photo didn&apos;t take, so it stays out of your outfits. Remove it below and shoot it again.
        </p>
      )}
      {item.status !== "failed" && item.status !== "processing" && item.needs_review && (
        <p className="mt-4 px-2.5 py-2 bg-zine-mustard border-2 border-zine-ink text-xs leading-snug">
          ● fittr wasn&apos;t sure about this one
          {item.cv_backend !== "sam2+openfashionclip" && " (the stand-in tagged it)"}. Stamp the right type and save:
        </p>
      )}

      <fieldset className="mt-4">
        <legend className="text-[11px] font-bold uppercase">Type</legend>
        <div className="flex flex-wrap gap-2 mt-2">
          {CATEGORIES.map((c, i) => {
            const on = form.category === c;
            return (
              <button
                key={c}
                type="button"
                aria-pressed={on}
                onClick={() => set("category", c)}
                className={`min-h-[44px] px-3 zine-display text-base tracking-wide zine-rot ${
                  on ? "border-2 border-zine-tomato text-zine-tomato-text bg-zine-tomato/10" : "border-[1.5px] border-dashed border-zine-ink"
                }`}
                style={{ "--r": on ? `${i % 2 ? -3 : 3}deg` : "0deg" }}
              >
                {on && "✓ "}
                {CATEGORY_LABEL[c]}
              </button>
            );
          })}
        </div>
      </fieldset>

      <label htmlFor="item-sub" className="block text-[11px] font-bold uppercase mt-4">
        Kind
      </label>
      <input
        id="item-sub"
        value={form.subcategory}
        onChange={(e) => set("subcategory", e.target.value)}
        placeholder="e.g. jeans, sneakers, hoodie"
        className="zine-input mt-1.5"
      />

      <fieldset className="mt-4">
        <legend className="text-[11px] font-bold uppercase">Color</legend>
        <div className="flex flex-wrap gap-1.5 mt-2">
          {PALETTE.map((c) => {
            const on = form.color === c;
            return (
              <button
                key={c}
                type="button"
                aria-pressed={on}
                onClick={() => set("color", c)}
                className={`min-h-[44px] px-2 text-[11px] flex items-center gap-1.5 border-2 ${
                  on ? "border-zine-ink bg-zine-card font-bold" : "border-transparent"
                }`}
              >
                <Swatch color={c} />
                {c}
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="mt-4">
        <legend className="text-[11px] font-bold uppercase">Style</legend>
        <div className="flex flex-wrap gap-2 mt-2">
          {STYLE_TAGS.map((t) => {
            const on = form.style_tags.includes(t);
            return (
              <button
                key={t}
                type="button"
                aria-pressed={on}
                onClick={() => toggleTag(t)}
                className={`min-h-[44px] px-3 text-[11px] font-bold uppercase border-2 border-zine-ink ${
                  on ? "bg-zine-ink text-zine-paper" : "bg-zine-paper-light"
                }`}
              >
                {on ? "✓ " : "+ "}
                {t}
              </button>
            );
          })}
        </div>
      </fieldset>

      <dl className="relative mt-5 bg-zine-card border-2 border-zine-ink py-2.5 pr-3 pl-8 text-xs leading-7">
        <span
          className="absolute left-2.5 top-1/2 -mt-1.5 w-3 h-3 rounded-full border-2 border-zine-ink bg-zine-paper"
          aria-hidden="true"
        />
        <div className="flex justify-between gap-3">
          <dt>COLOR</dt>
          <dd className="text-right">
            <Swatch color={item.color} /> {item.color || "—"}
            {item.secondary_color && ` + ${item.secondary_color}`}
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>STYLE</dt>
          <dd className="text-right">{(item.style_tags || []).join(" · ") || "—"}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>GOOD FOR</dt>
          <dd className="text-right">{goodFor}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>WORN</dt>
          <dd className="text-right">
            {item.wear_count || 0}×{lastWorn && ` · last ${lastWorn}`}
          </dd>
        </div>
        <div className="flex justify-between gap-3 leading-snug pt-1">
          <dt>TAGGED BY</dt>
          <dd className="text-right">{BACKEND[item.cv_backend] || BACKEND.heuristic}</dd>
        </div>
      </dl>

      <div aria-live="polite">
        {message && <Notice tone="info">{message}</Notice>}
        {error && <Notice title="That didn't work">{error}</Notice>}
      </div>

      <button type="submit" disabled={saving} className="zine-btn zine-btn-primary zine-btn-lg w-full mt-5">
        {saving ? "Saving..." : "Save tags"}
      </button>

      {confirmDelete ? (
        <div className="mt-4 border-2 border-dashed border-zine-tomato p-3 text-xs space-y-2">
          <p>Remove this piece, its photo and its tags for good? Outfits that used it lose it too.</p>
          <div className="flex gap-2">
            <button type="button" onClick={remove} className="zine-btn zine-btn-primary">
              Yes, remove it
            </button>
            <button type="button" onClick={() => setConfirmDelete(false)} className="zine-btn zine-btn-paper">
              Keep it
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirmDelete(true)}
          className="block mx-auto mt-3 min-h-[44px] px-3 text-xs text-zine-tomato-text underline"
        >
          remove from closet
        </button>
      )}
    </form>
  );
}

export default function ItemDetailPage() {
  const { user } = useAuth();
  const { query, isReady } = useRouter();
  return (
    <ZineShell title="Piece" authWhat="this piece">
      {user && isReady && query.id && <ItemSheet id={String(query.id)} />}
    </ZineShell>
  );
}

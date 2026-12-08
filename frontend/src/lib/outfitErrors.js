// Turns a failed /api/outfits/generate into words plus the one fix that helps.
// Codes come from the API (CLAUDE.md section 6).
export function describeMixError(err) {
  const code = err?.code;
  if (code === "LOCATION_REQUIRED") {
    return { title: "fittr needs your city", text: "Outfits follow the weather, so set a city (or allow location).", href: "/account#weather", cta: "Set your city →" };
  }
  if (code === "INSUFFICIENT_ITEMS") {
    return { title: "Not enough pieces yet", text: "Add at least one top and one bottom, then try again.", href: "/wardrobe/upload", cta: "+ Add a piece" };
  }
  if (code === "WEATHER_UNAVAILABLE" || err?.status === 502) {
    return { title: "The weather service is down", text: "fittr won't guess the weather. Try again in a minute.", retry: true };
  }
  return { title: "Couldn't make an outfit", text: err?.message || "Something went wrong. Try again.", retry: true };
}

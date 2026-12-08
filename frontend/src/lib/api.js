const API_BASE = process.env.NEXT_PUBLIC_API_URL || "";

let accessToken = null;

export const setStoredAccessToken = (token) => {
  accessToken = token;
  if (typeof window !== "undefined") {
    if (token) {
      sessionStorage.setItem("fittr_access_token", token);
    } else {
      sessionStorage.removeItem("fittr_access_token");
    }
  }
};

export const getStoredAccessToken = () => {
  if (accessToken) return accessToken;
  if (typeof window !== "undefined") {
    accessToken = sessionStorage.getItem("fittr_access_token");
  }
  return accessToken;
};

/**
 * Resilient Response Extractor
 * Safely deserializes JSON responses and catches HTML/plain-text gateway or server errors
 * without throwing SyntaxError: Unexpected token '<'.
 */
export async function parseResponseBody(response) {
  let rawText = "";
  try {
    rawText = await response.text();
  } catch {
    return { error: { message: "Failed to read response body from server." } };
  }

  if (!rawText || !rawText.trim()) {
    return response.ok ? {} : { error: { message: response.statusText || "Empty response from server." } };
  }

  try {
    return JSON.parse(rawText);
  } catch {
    let parsedMessage = "";
    if (rawText.includes("<title>")) {
      const titleMatch = rawText.match(/<title>(.*?)<\/title>/i);
      if (titleMatch && titleMatch[1]) {
        parsedMessage = titleMatch[1].trim();
      }
    } else if (rawText.includes("<h1>")) {
      const h1Match = rawText.match(/<h1>(.*?)<\/h1>/i);
      if (h1Match && h1Match[1]) {
        parsedMessage = h1Match[1].trim();
      }
    }

    if (!parsedMessage) {
      const stripped = rawText.replace(/<[^>]*>?/gm, "").trim();
      parsedMessage = stripped ? stripped.slice(0, 160) : (response.statusText || `HTTP ${response.status} error`);
    }

    return {
      text: rawText,
      error: {
        code: response.status === 413 ? "PAYLOAD_TOO_LARGE" : `HTTP_${response.status}`,
        message: parsedMessage,
        details: rawText.slice(0, 300),
      },
    };
  }
}

export async function apiRequest(endpoint, options = {}) {
  const url = `${API_BASE}${endpoint}`;
  const headers = { ...options.headers };

  const token = getStoredAccessToken();
  if (token && !headers["Authorization"]) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  // Set json content type unless sending FormData
  if (!(options.body instanceof FormData) && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const config = {
    ...options,
    headers,
    credentials: "include", // For HttpOnly refresh cookie
  };

  let response = await fetch(url, config);

  // If 401 Unauthorized, attempt single-flight access token renewal.
  // Auth endpoints are excluded: a 401 from the Google callback means the
  // sign-in itself failed, and refreshing would not help.
  if (response.status === 401 && !endpoint.startsWith("/api/auth/")) {
    const refreshed = await tryRefreshToken();
    if (refreshed) {
      headers["Authorization"] = `Bearer ${getStoredAccessToken()}`;
      response = await fetch(url, { ...config, headers });
    }
  }

  const data = await parseResponseBody(response);

  if (!response.ok) {
    const errorMsg = data?.error?.message || data?.message || (typeof data?.error === "string" ? data.error : "") || `Request failed with status ${response.status}`;
    const err = new Error(errorMsg);
    err.status = response.status;
    err.code = data?.error?.code || `HTTP_${response.status}`;
    err.details = data?.error?.details || data?.text;
    throw err;
  }

  return data;
}

let activeRefreshPromise = null;

async function tryRefreshToken() {
  if (activeRefreshPromise) {
    return activeRefreshPromise;
  }

  activeRefreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE}/api/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
      });
      if (res.ok) {
        const data = await parseResponseBody(res);
        if (data && data.access_token) {
          setStoredAccessToken(data.access_token);
          return true;
        }
      }
      setStoredAccessToken(null);
      return false;
    } catch {
      setStoredAccessToken(null);
      return false;
    } finally {
      activeRefreshPromise = null;
    }
  })();

  return activeRefreshPromise;
}

// 1. Auth API (Google-only sign-in)
export const authApi = {
  logout: () =>
    apiRequest("/api/auth/logout", {
      method: "POST",
    }).finally(() => {
      setStoredAccessToken(null);
    }),

  getGoogleAuthUrl: () => apiRequest("/api/auth/google", { method: "GET" }),

  handleGoogleCallback: (code, state) => {
    const params = new URLSearchParams();
    if (code) params.set("code", code);
    if (state) params.set("state", state);
    return apiRequest(`/api/auth/google/callback?${params.toString()}`, {
      method: "GET",
    });
  },
};

// 2. User API
export const userApi = {
  getMe: () => apiRequest("/api/users/me"),
  updateMe: (data) =>
    apiRequest("/api/users/me", {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  saveOnboarding: (data) =>
    apiRequest("/api/users/me/onboarding", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  deleteAccount: () =>
    apiRequest("/api/users/me", {
      method: "DELETE",
    }).finally(() => {
      setStoredAccessToken(null);
    }),
};

// 3. Items API
export const itemsApi = {
  uploadGarment: (formData) =>
    apiRequest("/api/items", {
      method: "POST",
      body: formData,
    }),

  pollJob: (jobId) => apiRequest(`/api/items/jobs/${jobId}`),

  getItems: (filters = {}) => {
    const params = new URLSearchParams();
    if (filters.category) params.set("category", filters.category);
    if (filters.color) params.set("color", filters.color);
    if (filters.needs_review !== undefined) params.set("needs_review", filters.needs_review);
    const qs = params.toString();
    return apiRequest(`/api/items${qs ? `?${qs}` : ""}`);
  },

  getItem: (id) => apiRequest(`/api/items/${id}`),

  updateItem: (id, data) =>
    apiRequest(`/api/items/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  deleteItem: (id) =>
    apiRequest(`/api/items/${id}`, {
      method: "DELETE",
    }),
};

// 4. Outfits API

// The API takes an action (accept / reject / worn); the pages track the
// resulting outfit status (accepted / rejected / worn).
const FEEDBACK_ACTION = { accepted: "accept", rejected: "reject", worn: "worn" };

export const outfitsApi = {
  // The server fetches the weather itself. Send device coordinates only when
  // the user has no saved city; otherwise the saved city is used.
  // `locked` (issue reels): slot -> item id kept through the spin; null keeps
  // an optional slot empty. The response adds `reels`: slot -> ids, best first.
  generateOutfit: ({ occasion, lat, lon, locked } = {}) =>
    apiRequest("/api/outfits/generate", {
      method: "POST",
      body: JSON.stringify({ occasion, lat, lon, locked }),
    }),

  // Live score for a look built on the reels (slot -> item id). Read only.
  scoreOutfit: ({ items, lat, lon }) =>
    apiRequest("/api/outfits/score", {
      method: "POST",
      body: JSON.stringify({ items, lat, lon }),
    }),

  getOutfit: (id) => apiRequest(`/api/outfits/${id}`),

  // The user's own name for an outfit; "" or null clears it.
  renameOutfit: (id, custom_name) =>
    apiRequest(`/api/outfits/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ custom_name }),
    }),

  submitFeedback: (id, status, feedback_notes = "") =>
    apiRequest(`/api/outfits/${id}/feedback`, {
      method: "POST",
      body: JSON.stringify({ action: FEEDBACK_ACTION[status] ?? status, feedback_notes }),
    }),

  getFavorites: () => apiRequest("/api/outfits/favorites"),

  toggleFavorite: (outfit_id, is_favorite = null) =>
    apiRequest("/api/outfits/favorites", {
      method: "POST",
      body: JSON.stringify({ outfit_id, is_favorite }),
    }),

  getHistory: () => apiRequest("/api/outfits/history"),

  generateCapsule: (days, occasion = "casual", forecast = null) =>
    apiRequest("/api/outfits/capsule", {
      method: "POST",
      body: JSON.stringify({ days, occasion, forecast }),
    }),

  getCapsule: (id) => apiRequest(`/api/outfits/capsule/${id}`),
};

// 5. Analytics API
export const analyticsApi = {
  getWardrobeAnalytics: (window = 30) =>
    apiRequest(`/api/analytics/wardrobe?window=${window}`),
};

// 6. Weather Proxy API (Open-Meteo, proxied and cached by our server)
export const weatherApi = {
  // With no coordinates the server uses the user's saved city.
  getWeather: (lat, lon) => {
    const params = new URLSearchParams();
    if (lat !== undefined && lat !== null) params.set("lat", lat);
    if (lon !== undefined && lon !== null) params.set("lon", lon);
    const qs = params.toString();
    return apiRequest(`/api/weather${qs ? `?${qs}` : ""}`);
  },

  // City search for the manual-location setting.
  geocode: (q) => apiRequest(`/api/weather/geocode?q=${encodeURIComponent(q)}`),
};


// Guided capture, check 6 (CLAUDE.md section 10.2): is this frame the type the
// user picked? Pass an AbortSignal: the camera gives up after a short timeout
// and shows the check as "not checked".
export const captureApi = {
  check: (frameBlob, type, { signal } = {}) => {
    const formData = new FormData();
    formData.append("frame", frameBlob, "frame.jpg");
    formData.append("type", type);
    return apiRequest("/api/capture/check", { method: "POST", body: formData, signal });
  },
};

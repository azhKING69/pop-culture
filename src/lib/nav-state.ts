const SCROLL_PREFIX = "popculture_scroll_v1:";
const STATE_PREFIX = "popculture_nav_state_v1:";
const LAST_ARCHIVE_KEY = "popculture_last_archive_url_v1";
const LAST_PERSON_KEY = "popculture_last_person_url_v1";
const LAST_SEARCH_RETURN_KEY = "popculture_last_search_return_v1";

function getMobileScrollContainer(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const el = document.getElementById("app-scroll");
  if (!el) return null;
  const oy = window.getComputedStyle(el).overflowY;
  return oy === "auto" || oy === "scroll" ? el : null;
}

export function scrollToY(y: number) {
  if (typeof window === "undefined") return;
  const el = getMobileScrollContainer();
  if (el) {
    el.scrollTo({ top: y, behavior: "instant" as ScrollBehavior });
  } else {
    window.scrollTo({ top: y, behavior: "instant" as ScrollBehavior });
  }
}

export function saveScroll(key: string, y?: number) {
  if (typeof window === "undefined") return;
  try {
    const el = getMobileScrollContainer();
    const scrollY = typeof y === "number" ? y : el ? el.scrollTop : window.scrollY;
    window.sessionStorage.setItem(SCROLL_PREFIX + key, String(Math.max(0, Math.round(scrollY))));
  } catch {
    // ignore storage errors
  }
}

export function consumeScroll(key: string): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(SCROLL_PREFIX + key);
    if (raw === null) return null;
    window.sessionStorage.removeItem(SCROLL_PREFIX + key);
    const n = parseInt(raw, 10);
    return Number.isFinite(n) && n >= 0 ? n : null;
  } catch {
    return null;
  }
}

export function saveNavState<T>(key: string, data: T) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(STATE_PREFIX + key, JSON.stringify(data));
  } catch {
    // ignore storage errors
  }
}

export function readNavState<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(STATE_PREFIX + key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function clearNavState(key: string) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(STATE_PREFIX + key);
  } catch {
    // ignore storage errors
  }
}

export function saveLastArchiveUrl(url: string) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(LAST_ARCHIVE_KEY, url);
  } catch {
    // ignore
  }
}

export function getLastArchiveUrl(fallback = "/discover"): string {
  if (typeof window === "undefined") return fallback;
  try {
    const v = window.sessionStorage.getItem(LAST_ARCHIVE_KEY);
    return v && v.startsWith("/discover") ? v : fallback;
  } catch {
    return fallback;
  }
}

export function saveLastPersonUrl(slug: string, url: string) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(`${LAST_PERSON_KEY}:${slug}`, url);
  } catch {
    // ignore
  }
}

export function getLastPersonUrl(slug: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  try {
    const v = window.sessionStorage.getItem(`${LAST_PERSON_KEY}:${slug}`);
    return v && v.startsWith("/person/") ? v : fallback;
  } catch {
    return fallback;
  }
}

export function saveSearchReturnUrl(url: string) {
  if (typeof window === "undefined") return;
  try {
    if (url && url.startsWith("/")) {
      window.sessionStorage.setItem(LAST_SEARCH_RETURN_KEY, url);
    }
  } catch {
    // ignore
  }
}

export function getSearchReturnUrl(fallback = "/"): string {
  if (typeof window === "undefined") return fallback;
  try {
    const v = window.sessionStorage.getItem(LAST_SEARCH_RETURN_KEY);
    return v && v.startsWith("/") ? v : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Quietly update URL query string via replaceState without pushing history entries
 * or triggering Next.js RSC reloads on every keystroke.
 */
export function replaceUrlQuietly(url: string) {
  if (typeof window === "undefined") return;
  const current = window.location.pathname + window.location.search;
  if (current === url) return;
  window.history.replaceState(window.history.state, "", url);
}

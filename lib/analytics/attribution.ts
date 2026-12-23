/**
 * Attribution parameter persistence & cross-domain checkout decoration for poseperfectmats.com.
 *
 * Captures paid-click IDs (fbclid, gclid, wbraid, gbraid, etc.), UTMs, and GA4 _gl
 * from the landing URL and persists them in sessionStorage + first-party cookie so
 * parameters survive SPA navigation and are forwarded onto failupinc.com checkout URLs
 * and Shopify cart attributes (surviving Shop Pay redirects).
 */

export const ATTRIBUTION_PARAM_KEYS = [
  "fbclid",
  "gclid",
  "wbraid",
  "gbraid",
  "dclid",
  "msclkid",
  "ttclid",
  "srsltid",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "utm_id",
] as const;

export const LINKER_PARAM_KEY = "_gl";
const STORAGE_KEY = "ppm_attribution_v1";
const COOKIE_KEY = "ppm_attrib";
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

export type AttributionParams = Record<string, string>;

function readCookieValue(name: string): string | undefined {
  if (typeof document === "undefined" || typeof document.cookie !== "string") {
    return undefined;
  }
  const prefix = `${name}=`;
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      const raw = trimmed.slice(prefix.length);
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  }
  return undefined;
}

function writeAttributionCookie(params: AttributionParams) {
  if (typeof document === "undefined") return;
  try {
    const serialized = encodeURIComponent(JSON.stringify(params));
    const secure =
      typeof window !== "undefined" && window.location?.protocol === "https:"
        ? "; Secure"
        : "";
    document.cookie = `${COOKIE_KEY}=${serialized}; Path=/; Max-Age=${COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${secure}`;
  } catch {
    // Ignore cookie errors in restricted contexts or non-DOM test environments.
  }
}

export function readStoredAttribution(): AttributionParams {
  if (typeof window === "undefined") return {};

  try {
    const rawSession = window.sessionStorage?.getItem(STORAGE_KEY);
    if (rawSession) {
      const parsed = JSON.parse(rawSession) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return Object.fromEntries(
          Object.entries(parsed).filter(
            (entry): entry is [string, string] =>
              typeof entry[0] === "string" &&
              typeof entry[1] === "string" &&
              entry[1].length > 0,
          ),
        );
      }
    }
  } catch {
    // Fall through to cookie lookup.
  }

  try {
    const rawCookie = readCookieValue(COOKIE_KEY);
    if (rawCookie) {
      const parsed = JSON.parse(rawCookie) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return Object.fromEntries(
          Object.entries(parsed).filter(
            (entry): entry is [string, string] =>
              typeof entry[0] === "string" &&
              typeof entry[1] === "string" &&
              entry[1].length > 0,
          ),
        );
      }
    }
  } catch {
    // Ignore malformed cookie data.
  }

  return {};
}

export function persistAttribution(params: AttributionParams): AttributionParams {
  const cleaned: AttributionParams = {};
  for (const [k, v] of Object.entries(params)) {
    if (v && v.trim()) cleaned[k] = v.trim();
  }
  if (typeof window !== "undefined" && Object.keys(cleaned).length > 0) {
    try {
      window.sessionStorage?.setItem(STORAGE_KEY, JSON.stringify(cleaned));
    } catch {
      // Ignore storage quota errors.
    }
    writeAttributionCookie(cleaned);
  }
  return cleaned;
}

/**
 * Reads attribution params from window.location.search and merges them over
 * any stored params so fresh campaign clicks update attribution while internal
 * navigation without query strings preserves it.
 */
export function captureAttributionFromWindow(): AttributionParams {
  const existing = readStoredAttribution();
  if (typeof window === "undefined") return existing;

  const search = window.location?.search ?? "";
  if (!search) return existing;

  let merged = { ...existing };
  let changed = false;
  try {
    const sp = new URLSearchParams(search);
    const allowed = new Set<string>([
      ...ATTRIBUTION_PARAM_KEYS,
      LINKER_PARAM_KEY,
    ]);
    sp.forEach((val, key) => {
      const trimmed = val.trim();
      if (allowed.has(key) && trimmed && merged[key] !== trimmed) {
        merged[key] = trimmed;
        changed = true;
      }
    });
  } catch {
    return existing;
  }

  if (changed) {
    merged = persistAttribution(merged);
  }
  return merged;
}

export function readMetaCookies(): { fbp?: string; fbc?: string } {
  const fbp = readCookieValue("_fbp");
  let fbc = readCookieValue("_fbc");
  if (!fbc) {
    const stored = readStoredAttribution();
    if (stored.fbclid) {
      fbc = `fb.1.${Date.now()}.${stored.fbclid}`;
    }
  }
  return {
    ...(fbp ? { fbp } : {}),
    ...(fbc ? { fbc } : {}),
  };
}

/**
 * Triggers Google's gtag cross-domain linker synchronously on a temporary anchor
 * pointing at targetOrigin so programmatic redirects (window.location.href = ...)
 * carry the official GA4/Google Ads `_gl` token across domains.
 */
export function getCrossDomainGlParam(
  targetOrigin = "https://failupinc.com",
): string | null {
  if (
    typeof document === "undefined" ||
    typeof document.createElement !== "function"
  ) {
    return null;
  }
  try {
    const a = document.createElement("a");
    a.href = `${targetOrigin.replace(/\/$/, "")}/`;
    a.style.display = "none";
    document.body?.appendChild(a);
    try {
      if (typeof MouseEvent === "function") {
        a.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      }
      const gl = new URL(a.href).searchParams.get(LINKER_PARAM_KEY);
      return gl || null;
    } finally {
      a.remove();
    }
  } catch {
    return null;
  }
}

export function decorateCheckoutUrl(
  checkoutUrl: string,
  options?: {
    attribution?: AttributionParams;
    gl?: string | null;
  },
): string {
  const attribution = options?.attribution ?? captureAttributionFromWindow();
  const gl = options?.gl ?? attribution[LINKER_PARAM_KEY] ?? null;

  const entries: Array<[string, string]> = [];
  for (const key of ATTRIBUTION_PARAM_KEYS) {
    const val = attribution[key];
    if (val) entries.push([key, val]);
  }
  if (gl) entries.push([LINKER_PARAM_KEY, gl]);

  if (entries.length === 0) return checkoutUrl;

  try {
    const url = new URL(checkoutUrl);
    let mutated = false;
    for (const [key, val] of entries) {
      if (!url.searchParams.has(key)) {
        url.searchParams.set(key, val);
        mutated = true;
      }
    }
    return mutated ? url.toString() : checkoutUrl;
  } catch {
    return checkoutUrl;
  }
}

export type ShopifyCartAttribute = {
  key: string;
  value: string;
};

export function toShopifyCartAttributes(
  attribution?: AttributionParams,
  metaCookies?: { fbp?: string; fbc?: string },
): ShopifyCartAttribute[] {
  const params = attribution ?? readStoredAttribution();
  const cookies = metaCookies ?? readMetaCookies();
  const attrs: ShopifyCartAttribute[] = [];

  for (const key of ATTRIBUTION_PARAM_KEYS) {
    const val = params[key];
    if (val) attrs.push({ key, value: val });
  }
  if (cookies.fbc) attrs.push({ key: "_fbc", value: cookies.fbc });
  if (cookies.fbp) attrs.push({ key: "_fbp", value: cookies.fbp });

  if (attrs.length > 0 && typeof window !== "undefined") {
    attrs.push({
      key: "_ppm_landing_host",
      value: window.location?.hostname || "poseperfectmats.com",
    });
  }

  return attrs;
}
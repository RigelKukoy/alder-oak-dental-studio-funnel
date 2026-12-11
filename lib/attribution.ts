// First-touch attribution capture (sessionStorage only, never localStorage, zero PII).
// Values validated against the contract regexes; invalid values are dropped to null.
import { LID, UTM_100, UTM_150 } from "./intakeRules";

export const ATTRIBUTION_KEY = "aod_attribution";

export interface Attribution {
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  utm_term: string | null;
  ref: string | null;
  landing_url: string | null;
}

type Store = Pick<Storage, "getItem" | "setItem">;

const EMPTY: Attribution = {
  utm_source: null,
  utm_medium: null,
  utm_campaign: null,
  utm_content: null,
  utm_term: null,
  ref: null,
  landing_url: null,
};

function param(url: URL, name: string, re: RegExp): string | null {
  const v = url.searchParams.get(name);
  return v !== null && re.test(v) ? v : null;
}

/** First-touch only: if a record already exists the new landing is ignored. */
export function captureAttribution(href: string, store: Store): void {
  if (store.getItem(ATTRIBUTION_KEY) !== null) return;
  let url: URL | null = null;
  try {
    url = new URL(href);
  } catch {
    url = null;
  }
  const found: Attribution = { ...EMPTY };
  if (url !== null) {
    found.utm_source = param(url, "utm_source", UTM_100);
    found.utm_medium = param(url, "utm_medium", UTM_100);
    found.utm_campaign = param(url, "utm_campaign", UTM_150);
    found.utm_content = param(url, "utm_content", UTM_150);
    found.utm_term = param(url, "utm_term", UTM_150);
    found.ref = param(url, "ref", LID);
    if (url.protocol === "https:") {
      found.landing_url = `${url.origin}${url.pathname}${url.search}`.slice(0, 500);
    }
  }
  store.setItem(ATTRIBUTION_KEY, JSON.stringify(found));
}

/** Stored record, or all nulls when nothing was captured yet. */
export function readAttribution(store: Store): Attribution {
  let parsed: Partial<Attribution> | null = null;
  try {
    const raw = store.getItem(ATTRIBUTION_KEY);
    if (raw === null) return { ...EMPTY };
    const v: unknown = JSON.parse(raw);
    if (typeof v !== "object" || v === null || Array.isArray(v)) return { ...EMPTY };
    parsed = v as Partial<Attribution>;
  } catch {
    return { ...EMPTY };
  }
  return {
    utm_source: typeof parsed.utm_source === "string" ? parsed.utm_source : null,
    utm_medium: typeof parsed.utm_medium === "string" ? parsed.utm_medium : null,
    utm_campaign: typeof parsed.utm_campaign === "string" ? parsed.utm_campaign : null,
    utm_content: typeof parsed.utm_content === "string" ? parsed.utm_content : null,
    utm_term: typeof parsed.utm_term === "string" ? parsed.utm_term : null,
    ref: typeof parsed.ref === "string" ? parsed.ref : null,
    landing_url: typeof parsed.landing_url === "string" ? parsed.landing_url : null,
  };
}

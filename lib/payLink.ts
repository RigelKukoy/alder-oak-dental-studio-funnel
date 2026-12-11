// Signed deposit links. A /pay or /plan link carries `exp` and `sig` next to `lid` and `service`, and
// POST /api/pay forwards nothing until the signature checks out, so a guessed lid cannot be marked paid.
//
// The link key is derived from BOOKING_SECRET (the same value as X-Booking-Secret), never BOOKING_SECRET
// itself, so a leaked pay-link signature or link key cannot be replayed as the header secret or vice versa.
// What n8n must compute for every link it sends:
//   linkKey = lowercase hex of HMAC-SHA256(BOOKING_SECRET, "paylink-v1")      (64 chars, used as a STRING)
//   exp = floor(now_unix_seconds) + ttl, as a plain decimal string, ttl <= 45 days (3888000 s)
//   msg = `${lid}|${service_key}|${exp}`                      (UTF-8, no spaces, no trailing newline)
//   sig = base64url(HMAC-SHA256(linkKey, msg)) with "+"→"-", "/"→"_" and the trailing "=" removed (43 chars)
//   link: https://<site>/pay?lid=<lid>&service=<service_key>&exp=<exp>&sig=<sig>   (/plan takes the same)
// n8n, two Crypto nodes (Action "Hmac", Type "SHA256" on both):
//   1. Value "paylink-v1", Secret = BOOKING_SECRET, Encoding "hex"           → linkKey
//   2. Value msg, Secret = linkKey (the 64-char hex text itself, not decoded bytes), Encoding "base64",
//      then apply the three replacements.
// Step 2 keys on the hex string's UTF-8 bytes because n8n's Hmac secret is a text field; hmacKey matches that.
//
// Only lib/payLink.ts holds the check; pages validate shape alone because they never see the secret.
// Enforced by: lib/payLink.test.ts (against node:crypto as an independent reference) and lib/pay.test.ts.

export const PAY_LINK_MAX_TTL_S = 45 * 24 * 60 * 60;

const EXP = /^\d{1,12}$/;
// 32 bytes → 43 base64url chars; the last char carries 2 unused bits that must be zero, so each
// signature has exactly one accepted spelling.
const SIG = /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/;

export interface PayLinkFields {
  lid: string;
  service_key: string;
  exp: string;
}

/** Shape-only check for pages that cannot verify; the server still verifies. */
export function payLinkShapeOk(exp: unknown, sig: unknown): boolean {
  return typeof exp === "string" && EXP.test(exp) && typeof sig === "string" && SIG.test(sig);
}

const HMAC = { name: "HMAC", hash: "SHA-256" } as const;
const utf8 = (s: string) => new TextEncoder().encode(s);

/** linkKey = lowercase hex of HMAC-SHA256(secret, "paylink-v1"), imported as its UTF-8 bytes (see header). */
async function hmacKey(secret: string, usage: "sign" | "verify"): Promise<CryptoKey> {
  const root = await crypto.subtle.importKey("raw", utf8(secret), HMAC, false, ["sign"]);
  const derived = new Uint8Array(await crypto.subtle.sign("HMAC", root, utf8("paylink-v1")));
  const linkKey = Array.from(derived, (b) => b.toString(16).padStart(2, "0")).join("");
  return crypto.subtle.importKey("raw", utf8(linkKey), HMAC, false, [usage]);
}

function message({ lid, service_key, exp }: PayLinkFields): Uint8Array<ArrayBuffer> {
  return utf8(`${lid}|${service_key}|${exp}`);
}

export async function signPayLink(secret: string, fields: PayLinkFields): Promise<string> {
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret, "sign"), message(fields)));
  return btoa(String.fromCharCode(...mac)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** True only for a well-formed, unexpired (<= 45 days out) link signed with `secret`. Never throws. */
export async function verifyPayLink(
  secret: string,
  fields: PayLinkFields & { sig: string },
  now: Date,
): Promise<boolean> {
  try {
    const { exp, sig } = fields;
    if (!payLinkShapeOk(exp, sig)) return false;
    const nowS = Math.floor(now.getTime() / 1000);
    const expS = Number(exp);
    if (expS <= nowS || expS > nowS + PAY_LINK_MAX_TTL_S) return false;
    const mac = Uint8Array.from(atob(sig.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    return await crypto.subtle.verify("HMAC", await hmacKey(secret, "verify"), mac, message(fields));
  } catch {
    return false;
  }
}

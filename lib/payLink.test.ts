import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { PAY_LINK_MAX_TTL_S, payLinkShapeOk, signPayLink, verifyPayLink } from "./payLink";

const SECRET = "test-secret";
const NOW = new Date("2026-12-05T15:00:00.000Z");
const NOW_S = Math.floor(NOW.getTime() / 1000);
const EXP = String(NOW_S + 3600);
const LINK = { lid: "aod_9f4c2a1b", service_key: "new_patient_exam", exp: EXP };

/** The n8n side computes this with two Crypto nodes; node:crypto is an independent implementation.
 * Step 1: linkKey = lowercase hex of HMAC-SHA256(BOOKING_SECRET, "paylink-v1"). Step 2 keys on that hex
 * string's UTF-8 bytes (not the 32 raw bytes), because n8n's Hmac action only takes a string secret. */
function reference(secret: string, lid: string, serviceKey: string, exp: string): string {
  const linkKey = createHmac("sha256", secret).update("paylink-v1").digest("hex");
  return createHmac("sha256", linkKey).update(`${lid}|${serviceKey}|${exp}`).digest("base64url");
}

/** The retired scheme: BOOKING_SECRET itself as the link HMAC key. */
function legacy(secret: string, lid: string, serviceKey: string, exp: string): string {
  return createHmac("sha256", secret).update(`${lid}|${serviceKey}|${exp}`).digest("base64url");
}

async function signedWith(exp: string, secret = SECRET) {
  return { ...LINK, exp, sig: await signPayLink(secret, { ...LINK, exp }) };
}

describe("signPayLink", () => {
  it("matches an independent HMAC-SHA256 base64url (no padding) over lid|service_key|exp", async () => {
    const sig = await signPayLink(SECRET, LINK);
    expect(sig).toBe(reference(SECRET, LINK.lid, LINK.service_key, LINK.exp));
    expect(sig).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("matches a fixed known-answer vector computed with node:crypto in two steps", async () => {
    const fields = { lid: "aod_00c0ffee", service_key: "implant_consult", exp: "1767225600" };
    const expected = reference("kat-booking-secret", fields.lid, fields.service_key, fields.exp);
    const sig = await signPayLink("kat-booking-secret", fields);
    expect(sig).toBe(expected);
    const at = new Date((Number(fields.exp) - 60) * 1000);
    expect(await verifyPayLink("kat-booking-secret", { ...fields, sig }, at)).toBe(true);
  });
});

describe("verifyPayLink", () => {
  it("accepts a link signed with the same secret before it expires", async () => {
    expect(await verifyPayLink(SECRET, await signedWith(EXP), NOW)).toBe(true);
  });

  it("accepts a signature produced by the reference implementation", async () => {
    const sig = reference(SECRET, LINK.lid, LINK.service_key, LINK.exp);
    expect(await verifyPayLink(SECRET, { ...LINK, sig }, NOW)).toBe(true);
  });

  it("rejects a tampered lid, service_key or exp", async () => {
    const good = await signedWith(EXP);
    expect(await verifyPayLink(SECRET, { ...good, lid: "aod_00000001" }, NOW)).toBe(false);
    expect(await verifyPayLink(SECRET, { ...good, service_key: "implant_consult" }, NOW)).toBe(false);
    expect(await verifyPayLink(SECRET, { ...good, exp: String(NOW_S + 3601) }, NOW)).toBe(false);
  });

  it("rejects a signature keyed directly on BOOKING_SECRET (the retired scheme)", async () => {
    const sig = legacy(SECRET, LINK.lid, LINK.service_key, LINK.exp);
    expect(await verifyPayLink(SECRET, { ...LINK, sig }, NOW)).toBe(false);
  });

  it("rejects a signature made with another secret", async () => {
    expect(await verifyPayLink(SECRET, await signedWith(EXP, "other-secret"), NOW)).toBe(false);
  });

  it("rejects an expired link: exp equal to now or earlier", async () => {
    expect(await verifyPayLink(SECRET, await signedWith(String(NOW_S)), NOW)).toBe(false);
    expect(await verifyPayLink(SECRET, await signedWith(String(NOW_S - 1)), NOW)).toBe(false);
    expect(await verifyPayLink(SECRET, await signedWith(String(NOW_S + 1)), NOW)).toBe(true);
  });

  it("rejects exp more than 45 days out, accepts exactly 45 days", async () => {
    expect(PAY_LINK_MAX_TTL_S).toBe(45 * 24 * 60 * 60);
    const edge = String(NOW_S + PAY_LINK_MAX_TTL_S);
    expect(await verifyPayLink(SECRET, await signedWith(edge), NOW)).toBe(true);
    const past = String(NOW_S + PAY_LINK_MAX_TTL_S + 1);
    expect(await verifyPayLink(SECRET, await signedWith(past), NOW)).toBe(false);
  });

  it("rejects malformed exp even when the signature covers it", async () => {
    for (const exp of ["", "12a", "-1", ` ${EXP}`, "1".repeat(13), `${EXP}.0`]) {
      expect(await verifyPayLink(SECRET, await signedWith(exp), NOW)).toBe(false);
    }
  });

  it("rejects malformed and non-canonical signatures", async () => {
    const good = await signedWith(EXP);
    // Same 32 decoded bytes, different text: the last char's two unused low bits set.
    const B64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    const lowBits = good.sig.slice(0, 42) + B64URL[B64URL.indexOf(good.sig[42]!) + 1];
    for (const sig of [
      "",
      good.sig.slice(0, 42),
      `${good.sig}A`,
      `${good.sig}=`,
      good.sig.replace(/^./, "+"),
      lowBits,
    ]) {
      expect(await verifyPayLink(SECRET, { ...good, sig }, NOW)).toBe(false);
    }
  });

  it("returns false instead of throwing on an unusable secret or non-string input", async () => {
    const good = await signedWith(EXP);
    await expect(verifyPayLink("", good, NOW)).resolves.toBe(false);
    const garbage = { ...good, sig: 42 } as unknown as typeof good;
    await expect(verifyPayLink(SECRET, garbage, NOW)).resolves.toBe(false);
  });
});

describe("payLinkShapeOk", () => {
  it("accepts the shape the server verifies and nothing else", async () => {
    const good = await signedWith(EXP);
    expect(payLinkShapeOk(good.exp, good.sig)).toBe(true);
    expect(payLinkShapeOk(null, good.sig)).toBe(false);
    expect(payLinkShapeOk(good.exp, null)).toBe(false);
    expect(payLinkShapeOk("12a", good.sig)).toBe(false);
    expect(payLinkShapeOk(good.exp, `${good.sig}=`)).toBe(false);
  });
});

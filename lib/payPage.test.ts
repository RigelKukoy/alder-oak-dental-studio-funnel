// The /pay page is server-rendered, so its gate must be the same HMAC + expiry check that POST /api/pay
// applies, not a shape check: an expired or tampered link renders no action buttons. runtimeEnv() is
// replaced with a fixed test secret, and the real page component is rendered, so this asserts the SSR
// output rather than copying the page's logic into a test helper.
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it, vi } from "vitest";
import PayPage from "../app/pages/pay.astro";
import { signPayLink } from "./payLink";
import type * as PortalApi from "./portalApi";

vi.mock("./portalApi", async (importOriginal) => {
  const actual = await importOriginal<typeof PortalApi>();
  return { ...actual, runtimeEnv: async () => ({ BOOKING_SECRET: "test-secret" }) };
});

const SECRET = "test-secret";
const NOW_S = Math.floor(Date.now() / 1000);
const LID = "aod_9f4c2a1b";
const SERVICE = "new_patient_exam";
const FUTURE = String(NOW_S + 3600);
const PAST = String(NOW_S - 60);
const EXPIRED = "This payment link is incomplete or expired.";

let container: AstroContainer;

beforeAll(async () => {
  container = await AstroContainer.create();
});

function href(exp: string | null, sig: string | null): string {
  const query = new URLSearchParams({ lid: LID, service: SERVICE });
  if (exp !== null) query.set("exp", exp);
  if (sig !== null) query.set("sig", sig);
  return `http://localhost/pay?${query.toString()}`;
}

async function render(exp: string | null, sig: string | null): Promise<string> {
  return container.renderToString(PayPage, {
    request: new Request(href(exp, sig)),
    partial: false,
  });
}

async function signed(exp: string): Promise<string> {
  return signPayLink(SECRET, { lid: LID, service_key: SERVICE, exp });
}

describe("/pay SSR link gate", () => {
  it("renders the deposit card and both actions for a correctly signed, unexpired link", async () => {
    const html = await render(FUTURE, await signed(FUTURE));
    expect(html).toContain("$25");
    expect(html).toContain("Simulate Deposit Paid");
    expect(html).toContain("Flag Billing Question / Dispute");
    expect(html).not.toContain(EXPIRED);
  });

  it("renders no action buttons when one signature character is changed", async () => {
    const sig = await signed(FUTURE);
    const tampered = (sig[0] === "A" ? "B" : "A") + sig.slice(1);
    expect(tampered).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(tampered).not.toBe(sig);

    const html = await render(FUTURE, tampered);
    expect(html).toContain(EXPIRED);
    expect(html).not.toContain("<button");
  });

  it("renders no action buttons when exp is in the past, even under a valid signature", async () => {
    const html = await render(PAST, await signed(PAST));
    expect(html).toContain(EXPIRED);
    expect(html).not.toContain("<button");
  });

  it("renders no action buttons when exp or sig is absent", async () => {
    for (const [exp, sig] of [
      [null, null],
      [FUTURE, null],
      [null, "x"],
    ] as const) {
      const html = await render(exp, sig);
      expect(html).toContain(EXPIRED);
      expect(html).not.toContain("<button");
    }
  });
});

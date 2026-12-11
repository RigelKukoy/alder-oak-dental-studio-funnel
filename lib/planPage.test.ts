// /plan is server-rendered from the query string, so its CTA links are asserted against the rendered
// HTML. The signature covers `lid|service|exp`, so the CTA has to carry the query `service` spelling and
// the query exp/sig unchanged; re-deriving the service from a card silently produced links that /pay
// rejects (e2e12080609 B06, F3). The real page component is rendered here, not a copy of its logic.
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import PlanPage from "../app/pages/plan.astro";
import { signPayLink } from "./payLink";

const SECRET = "test-secret";
const LID = "aod_9f4c2a1b";
const EXP = String(Math.floor(Date.now() / 1000) + 3600);

let container: AstroContainer;
let sig: string;

beforeAll(async () => {
  container = await AstroContainer.create();
  sig = await signPayLink(SECRET, { lid: LID, service_key: "new_patient_exam", exp: EXP });
});

function render(service: string | null): Promise<string> {
  const query = new URLSearchParams({ lid: LID });
  if (service !== null) query.set("service", service);
  query.set("exp", EXP);
  query.set("sig", sig);
  return container.renderToString(PlanPage, {
    request: new Request(`http://localhost/plan?${query.toString()}`),
    partial: false,
  });
}

function payLinks(html: string): URL[] {
  return [...html.matchAll(/href="(\/pay\?[^"]*)"/g)].map(
    (m) => new URL(m[1].replaceAll("&amp;", "&"), "http://localhost"),
  );
}

describe("/plan deposit CTA", () => {
  it("passes a signed non-plan service through verbatim", async () => {
    const html = await render("new_patient_exam");
    const links = payLinks(html);

    expect(links).toHaveLength(1);
    expect(links[0].searchParams.get("service")).toBe("new_patient_exam");
    expect(links[0].searchParams.get("lid")).toBe(LID);
    expect(links[0].searchParams.get("exp")).toBe(EXP);
    expect(links[0].searchParams.get("sig")).toBe(sig);
    expect(html).not.toContain("Illustrative, 0% APR");
  });

  it("passes a signed plan service through verbatim", async () => {
    const html = await render("invisalign_consult");
    const links = payLinks(html);

    expect(links).toHaveLength(1);
    expect(links[0].searchParams.get("service")).toBe("invisalign_consult");
    expect(links[0].searchParams.get("sig")).toBe(sig);
    expect(html).toContain("Illustrative, 0% APR");
  });

  it("shows both plan cards when no service is named", async () => {
    const links = payLinks(await render(null));
    expect(links.map((u) => u.searchParams.get("service"))).toEqual([
      "invisalign_consult",
      "implant_consult",
    ]);
  });

  it("drops an unknown service instead of echoing it", async () => {
    const html = await render("not_a_service");
    const links = payLinks(html);

    expect(links).toHaveLength(2);
    expect(html).not.toContain("not_a_service");
  });
});

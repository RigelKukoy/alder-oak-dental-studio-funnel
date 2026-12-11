import { experimental_AstroContainer as AstroContainer } from "astro/container";
// @ts-expect-error jsdom is hoisted from the studio workspace and ships no type declarations.
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import BookingWizard from "../components/BookingWizard.astro";

const SCOPE_ATTR_RE = /^data-astro-cid-[a-z0-9]+$/;

async function renderBookPage(): Promise<Document> {
  const container = await AstroContainer.create();
  const html = await container.renderToString(BookingWizard, {
    props: { startOpen: true },
    request: new Request("https://alder-oak.example/book"),
  });
  return new JSDOM(html).window.document;
}

describe("BookingWizard recoverable (503) fallback", () => {
  it("renders the amber card with a real Try again button and the call link", async () => {
    const doc = await renderBookPage();
    const tpl = doc.querySelector<HTMLTemplateElement>("template[data-bw-recover]");
    expect(tpl, "fallback markup must be rendered server-side inside an inert template").not.toBeNull();

    const card = tpl!.content.querySelector<HTMLElement>(".bw-err");
    expect(card, "the recoverable message renders as the amber .bw-err card").not.toBeNull();
    expect(card!.textContent).toContain("Your details are still here");

    const retry = card!.querySelector<HTMLButtonElement>("button.bw-retry");
    expect(retry, "Try again must be a real <button>").not.toBeNull();
    expect(retry!.type).toBe("button");
    expect(retry!.textContent?.trim()).toBe("Try again");

    const phone = card!.querySelector<HTMLAnchorElement>('a[href="tel:+15035550194"]');
    expect(phone, "tap-to-call link is present").not.toBeNull();
    expect(phone!.textContent).toBe("(503) 555-0194");
  });

  it("scopes every fallback node so the component's amber-card styles match it after cloning", async () => {
    const doc = await renderBookPage();
    const tpl = doc.querySelector<HTMLTemplateElement>("template[data-bw-recover]");
    expect(tpl).not.toBeNull();

    const nodes = [...tpl!.content.querySelectorAll("*")];
    expect(nodes.length).toBeGreaterThan(0);
    for (const node of nodes) {
      const scoped = [...node.attributes].some((attr) => SCOPE_ATTR_RE.test(attr.name));
      expect(scoped, `<${node.tagName.toLowerCase()}> must carry the component scope attribute`).toBe(true);
    }
  });
});

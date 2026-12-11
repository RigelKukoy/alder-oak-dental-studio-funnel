import { describe, expect, it } from "vitest";
import { buildLlmsTxt, buildSitemapXml, seo } from "./seo";

const LEGAL = [
  ["/privacy", "Privacy"],
  ["/terms", "Terms"],
  ["/sms-terms", "SMS Terms"],
] as const;

const OPERATIONAL = ["/revive", "/plan", "/pay", "/review", "/unsubscribe"] as const;

function urlBlock(xml: string, loc: string): string {
  const locIndex = xml.indexOf(`<loc>${loc}</loc>`);
  if (locIndex === -1) return "";
  const start = xml.lastIndexOf("<url>", locIndex);
  const end = xml.indexOf("</url>", locIndex);
  return xml.slice(start, end + "</url>".length);
}

describe("buildSitemapXml", () => {
  const siteUrl = (seo as NonNullable<typeof seo>).siteUrl;
  const xml = buildSitemapXml(seo);

  it("keeps the home page at priority 1", () => {
    expect(urlBlock(xml, `${siteUrl}/`)).toContain("<priority>1</priority>");
  });

  it.each(LEGAL)("lists %s yearly at priority 0.3", (path) => {
    const block = urlBlock(xml, `${siteUrl}${path}`);
    expect(block).toContain(`<loc>${siteUrl}${path}</loc>`);
    expect(block).toContain("<changefreq>yearly</changefreq>");
    expect(block).toContain("<priority>0.3</priority>");
  });

  it.each(OPERATIONAL)("never lists the operational route %s", (path) => {
    expect(xml).not.toContain(`<loc>${siteUrl}${path}`);
  });
});

describe("buildLlmsTxt", () => {
  const siteUrl = (seo as NonNullable<typeof seo>).siteUrl;
  const txt = buildLlmsTxt(seo) ?? "";

  it.each(LEGAL)("links %s with its label", (path, label) => {
    expect(txt).toContain(`- [${label}](${siteUrl}${path})`);
  });

  it.each(OPERATIONAL)("never links the operational route %s", (path) => {
    expect(txt).not.toContain(`${siteUrl}${path}`);
  });
});

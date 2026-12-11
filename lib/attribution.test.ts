import { describe, expect, it } from "vitest";
import { captureAttribution, readAttribution } from "./attribution";

function mem(initial: Record<string, string> = {}): Pick<Storage, "getItem" | "setItem"> {
  const m = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (k: string): string | null => (m.has(k) ? (m.get(k) as string) : null),
    setItem: (k: string, v: string): void => {
      m.set(k, v);
    },
  };
}

const BASE = "https://alderoak.example/?utm_source=meta_ads&utm_medium=cpc&utm_campaign=portland_invisalign_q4&utm_content=video_ad_02&utm_term=invisalign_portland&ref=aod_000142";

describe("captureAttribution", () => {
  it("captures valid utms, ref, and landing url on first touch", () => {
    const store = mem();
    captureAttribution(BASE, store);
    expect(readAttribution(store)).toEqual({
      utm_source: "meta_ads",
      utm_medium: "cpc",
      utm_campaign: "portland_invisalign_q4",
      utm_content: "video_ad_02",
      utm_term: "invisalign_portland",
      ref: "aod_000142",
      landing_url: BASE,
    });
  });

  it("never overwrites an existing first-touch record", () => {
    const store = mem();
    captureAttribution(BASE, store);
    captureAttribution("https://alderoak.example/?utm_source=other&ref=aod_9f4c2a1b", store);
    expect(readAttribution(store).utm_source).toBe("meta_ads");
    expect(readAttribution(store).ref).toBe("aod_000142");
  });

  it("drops invalid utm and ref values to null", () => {
    const store = mem();
    captureAttribution("https://alderoak.example/?utm_source=bad+value%21&utm_campaign=" + "a".repeat(151) + "&ref=xyz", store);
    const found = readAttribution(store);
    expect(found.utm_source).toBeNull();
    expect(found.utm_campaign).toBeNull();
    expect(found.ref).toBeNull();
  });

  it("strips the hash from landing_url and truncates to 500 chars", () => {
    const store = mem();
    captureAttribution(`${BASE}#/book`, store);
    expect(readAttribution(store).landing_url).toBe(BASE);

    const long = mem();
    const href = `https://alderoak.example/${"a".repeat(600)}?utm_source=x`;
    captureAttribution(href, long);
    const landing = readAttribution(long).landing_url as string;
    expect(landing.length).toBe(500);
    expect(landing).not.toContain("#");
    expect(landing.startsWith("https://alderoak.example/")).toBe(true);
  });

  it("stores null landing_url on non-https (e.g. http localhost)", () => {
    const store = mem();
    captureAttribution("http://localhost:3000/?utm_source=meta_ads", store);
    const found = readAttribution(store);
    expect(found.landing_url).toBeNull();
    expect(found.utm_source).toBe("meta_ads");
  });
});

describe("readAttribution", () => {
  it("returns all nulls on an empty store", () => {
    expect(readAttribution(mem())).toEqual({
      utm_source: null,
      utm_medium: null,
      utm_campaign: null,
      utm_content: null,
      utm_term: null,
      ref: null,
      landing_url: null,
    });
  });
});

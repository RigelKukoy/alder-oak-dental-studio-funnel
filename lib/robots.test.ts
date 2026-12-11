// Renders the pages in-process through Astro's Container API, so the robots directive is checked
// without a dev server and the suite never skips.
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import PayPage from "../app/pages/pay.astro";
import PlanPage from "../app/pages/plan.astro";
import PrivacyPage from "../app/pages/privacy.astro";
import ReviewPage from "../app/pages/review.astro";
import RevivePage from "../app/pages/revive.astro";
import SmsTermsPage from "../app/pages/sms-terms.astro";
import TermsPage from "../app/pages/terms.astro";
import ThanksPage from "../app/pages/revive/thanks.astro";
import UnsubscribePage from "../app/pages/unsubscribe.astro";

const NOINDEX = '<meta name="robots" content="noindex, nofollow">';
const INDEX = '<meta name="robots" content="index, follow">';

const OPERATIONAL = [
  ["/revive?seg=overdue_recall", RevivePage],
  ["/revive/thanks?lid=aod_9f4c2a1b", ThanksPage],
  ["/plan?lid=aod_9f4c2a1b", PlanPage],
  ["/pay?lid=aod_9f4c2a1b&service=new_patient_exam", PayPage],
  ["/review?lid=aod_9f4c2a1b", ReviewPage],
  ["/unsubscribe", UnsubscribePage],
] as const;

const PUBLIC = [
  ["/privacy", PrivacyPage],
  ["/terms", TermsPage],
  ["/sms-terms", SmsTermsPage],
] as const;

let container: AstroContainer;

beforeAll(async () => {
  container = await AstroContainer.create();
});

async function html(path: string, page: (typeof OPERATIONAL)[number][1] | (typeof PUBLIC)[number][1]) {
  return container.renderToString(page, {
    request: new Request(`http://localhost${path}`),
    partial: false,
  });
}

describe("operational routes", () => {
  it.each(OPERATIONAL)("%s renders noindex, nofollow", async (path, page) => {
    expect(await html(path, page)).toContain(NOINDEX);
  });
});

describe("public legal routes", () => {
  it.each(PUBLIC)("%s stays indexable", async (path, page) => {
    expect(await html(path, page)).toContain(INDEX);
  });
});

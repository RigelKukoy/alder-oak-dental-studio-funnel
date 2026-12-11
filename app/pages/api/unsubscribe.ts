// POST /api/unsubscribe — the no-JS confirm button's endpoint. Accepts JSON or an urlencoded form,
// validates the token/email pair, forwards exactly `{ t, e }` to n8n and answers JSON for scripts or a
// 303 back to /unsubscribe for plain HTML forms. Zero enumeration: an unknown token gets the same
// success for the same cost as a known one. Transport guards, reply shape and the n8n forward live in
// lib/portalApi.ts, shared with the other portal routes.
// Enforced by: lib/unsubscribe.test.ts.
import type { APIRoute } from "astro";
import {
  forward,
  idempotencyKey,
  portalConfig,
  readBody,
  reply,
  runtimeEnv,
  type PortalDeps,
  type PortalEnv,
} from "../../../lib/portalApi";
import { validEmail, validToken } from "../../../lib/unsubscribe";

export type UnsubscribeEnv = PortalEnv;

export const prerender = false;

const FORM_MEDIA_TYPE = "application/x-www-form-urlencoded";

interface Credentials {
  t: string;
  e: string;
}

/** Normalized pair, or null when either half is missing or malformed. */
function credentials(data: Record<string, unknown>): Credentials | null {
  const t = data.t;
  const e = data.e;
  if (!validToken(t) || !validEmail(e)) return null;
  return { t: t.trim(), e: e.trim().toLowerCase() };
}

function redirect(location: string): Response {
  return new Response(null, { status: 303, headers: { Location: location, "Cache-Control": "no-store" } });
}

/** A form submit goes back to the page; a script gets the contract's JSON. */
function failure(form: boolean, creds: Credentials): Response {
  if (!form) return reply(503, { status: "unavailable" });
  // The page asks for the address again rather than carrying it in the URL.
  return redirect(`/unsubscribe?error=1&t=${encodeURIComponent(creds.t)}`);
}

/**
 * Validates and answers one unsubscribe request. Pure of globals: env, fetch, clock and sleep all
 * arrive as arguments so the tests can drive every branch without network or wall time.
 */
export async function handleUnsubscribe(
  request: Request,
  env: UnsubscribeEnv = {},
  deps: Partial<PortalDeps> = {},
): Promise<Response> {
  const parsed = await readBody(request, { accept: ["json", "form"] });
  if (!parsed.ok) {
    // A form that never reached validation (duplicate key, oversized body) restarts at the page; bad
    // method or media type is a caller error and stays JSON.
    const isForm = (request.headers.get("Content-Type") ?? "").split(";")[0]!.trim().toLowerCase() === FORM_MEDIA_TYPE;
    if (isForm && (parsed.status === 400 || parsed.status === 413)) return redirect("/unsubscribe");
    return reply(parsed.status, { status: "invalid" }, parsed.status === 405 ? { Allow: "POST" } : {});
  }

  const form = parsed.kind === "form";
  const creds = credentials(parsed.data);
  if (creds === null) return form ? redirect("/unsubscribe") : reply(422, { status: "invalid" });

  const config = portalConfig(env);
  if (config === null) return failure(form, creds);

  const delivered = await forward({
    base: config.base,
    secret: config.secret,
    path: "/webhook/dental-unsubscribe",
    payload: { t: creds.t, e: creds.e },
    key: idempotencyKey(request),
    deps,
  });
  if (!delivered.ok) return failure(form, creds);

  return form ? redirect("/unsubscribe?done=1") : reply(200, { status: "ok" });
}

export const POST: APIRoute = async ({ request }) => handleUnsubscribe(request, await runtimeEnv());

// Every other method gets the handler's 405 (with Allow: POST).
export const ALL: APIRoute = POST;

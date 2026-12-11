// POST /api/review — the post-visit feedback the private form sends. Validates the link reference, the
// 1..5 rating and the optional note, forwards one `action: "review"` event to n8n and answers 200. It
// stores nothing itself. Order is the contract: method → content type → declared size → capped read →
// JSON object → lid → rating → comment → env → deliver → reply. Nothing here logs; the comment never
// reaches a log line or an error string. The transport guards and the n8n forward live in
// lib/portalApi.ts, shared with the other portal routes.
// Enforced by: lib/review.test.ts.
import type { APIRoute } from "astro";
import { LID } from "../../../lib/intakeRules";
import {
  DEFAULT_DEPS,
  forward,
  idempotencyKey,
  portalConfig,
  readBody,
  reply,
  runtimeEnv,
  type PortalDeps,
  type PortalEnv,
} from "../../../lib/portalApi";

export { MAX_BODY_BYTES } from "../../../lib/portalApi";
export type ReviewEnv = PortalEnv;

export const prerender = false;

const COMMENT_LIMIT = 1000;

interface ReviewPayload {
  lid: string;
  action: "review";
  rating: number;
  comment: string | null;
  idempotency_key: string;
  received_at: string;
}

/** Rating: a JSON number, integer, 1..5. Strings such as "5" are invalid by contract. */
function validRating(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5;
}

/**
 * Validates and answers one review event. Pure of globals: env, fetch, clock and sleep all arrive as
 * arguments so the tests can drive every branch without network or wall time.
 */
export async function handleReview(
  request: Request,
  env: ReviewEnv = {},
  deps: Partial<PortalDeps> = {},
): Promise<Response> {
  const parsed = await readBody(request, { accept: ["json"] });
  if (!parsed.ok) {
    const headers: Record<string, string> = parsed.error === "method_not_allowed" ? { Allow: "POST" } : {};
    return reply(parsed.status, { status: "invalid", error: parsed.error }, headers);
  }
  const b = parsed.data;

  const invalid = (field: string) => reply(422, { status: "invalid", field });

  // First failing field wins, in contract §10 table order.
  const lid = b.lid;
  if (typeof lid !== "string" || !LID.test(lid)) return invalid("lid");

  const rating = b.rating;
  if (!validRating(rating)) return invalid("rating");

  let comment: string | null = null;
  if (b.comment !== undefined) {
    if (typeof b.comment !== "string") return invalid("comment");
    const trimmed = b.comment.trim();
    if (trimmed.length > COMMENT_LIMIT) return invalid("comment");
    comment = trimmed === "" ? null : trimmed;
  }

  // https-only base: a cleartext or malformed endpoint is a misconfiguration, not a delivery attempt.
  const config = portalConfig(env);
  if (config === null) return reply(503, { status: "unavailable" });

  const { now: clock = DEFAULT_DEPS.now } = deps;
  const key = idempotencyKey(request);

  const payload: ReviewPayload = {
    lid,
    action: "review",
    rating,
    comment,
    idempotency_key: key,
    received_at: clock().toISOString(),
  };

  const delivered = await forward({
    base: config.base,
    secret: config.secret,
    path: "/webhook/dental-portal-event",
    payload,
    key,
    deps,
  });
  if (!delivered.ok) return reply(503, { status: "unavailable" });

  return reply(200, { status: "ok", lid });
}

export const POST: APIRoute = async ({ request }) => handleReview(request, await runtimeEnv());

// Every other method gets the handler's 405 (with Allow: POST).
export const ALL: APIRoute = POST;

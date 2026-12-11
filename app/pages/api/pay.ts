// POST /api/pay — the /pay page's deposit action. Validates the link and intent, then forwards a single
// portal event to n8n; it charges nothing (the demo keeps no card data). Money is read only from
// lib/serviceSheet.ts: a client amountCents/amount field is never parsed, so it can never be forwarded.
// The link itself is authenticated: exp/sig must be an HMAC over lid|service_key|exp under BOOKING_SECRET
// (lib/payLink.ts), so a guessed lid cannot be marked paid. Order is the contract: method → content type →
// declared size → capped read → JSON object → lid → service_key → action → note → exp/sig shape → env →
// signature → deposit rule → deliver → reply. Nothing here logs.
// Enforced by: lib/pay.test.ts.
import type { APIRoute } from "astro";
import { findService } from "../../../lib/serviceSheet";
import { LID } from "../../../lib/intakeRules";
import { payLinkShapeOk, verifyPayLink } from "../../../lib/payLink";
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
export type PayEnv = PortalEnv;

export const prerender = false;

export type PayAction = "paid" | "dispute";

const ACTIONS: Record<string, PayAction> = { paid: "paid", dispute: "dispute" };
const NOTE_LIMIT = 500;
const UNAVAILABLE = { status: "unavailable" } as const;

interface PayPayload {
  lid: string;
  service_key: string;
  action: PayAction;
  amountCents: number;
  note: string | null;
  idempotency_key: string;
  received_at: string;
}

/**
 * Validates and answers one deposit action. Pure of globals: env, fetch, clock and sleep arrive as
 * arguments so the tests can drive every branch without network or wall time.
 */
export async function handlePay(
  request: Request,
  env: PayEnv = {},
  deps: Partial<PortalDeps> = {},
): Promise<Response> {
  const parsed = await readBody(request, { accept: ["json"] });
  if (!parsed.ok) {
    if (parsed.error === "method_not_allowed") {
      return reply(405, { status: "invalid", error: "method_not_allowed" }, { Allow: "POST" });
    }
    return reply(parsed.status, { status: "invalid", error: parsed.error });
  }
  const b = parsed.data;
  const invalid = (field: string) => reply(422, { status: "invalid", field });

  const lid = typeof b.lid === "string" ? b.lid.trim() : "";
  if (!LID.test(lid)) return invalid("lid");

  const serviceKey = typeof b.service_key === "string" ? b.service_key.trim() : "";
  const service = findService(serviceKey);
  if (service === undefined) return invalid("service_key");

  const action = typeof b.action === "string" ? b.action.trim() : "";
  const kind = ACTIONS[action];
  if (kind === undefined) return invalid("action");

  const rawNote = b.note;
  if (rawNote !== undefined && typeof rawNote !== "string") return invalid("note");
  const note = typeof rawNote === "string" ? rawNote.trim() : "";
  if (note.length > NOTE_LIMIT) return invalid("note");

  const { exp, sig } = b;
  if (typeof exp !== "string" || typeof sig !== "string" || !payLinkShapeOk(exp, sig)) return invalid("sig");

  const config = portalConfig(env);
  if (config === null) return reply(503, UNAVAILABLE);

  const { now: clock = DEFAULT_DEPS.now } = deps;
  if (!(await verifyPayLink(config.secret, { lid, service_key: service.key, exp, sig }, clock()))) {
    return invalid("sig");
  }

  // A deposit that the sheet does not require cannot be "paid"; a billing question is still allowed.
  if (kind === "paid" && !service.deposit.required) return invalid("service_key");

  const key = idempotencyKey(request);
  const payload: PayPayload = {
    lid,
    service_key: service.key,
    action: kind,
    amountCents: service.deposit.amountCents,
    note: note === "" ? null : note,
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
  if (!delivered.ok) return reply(503, UNAVAILABLE);

  return reply(200, {
    status: "ok",
    lid,
    action: payload.action,
    amountCents: service.deposit.amountCents,
  });
}

export const POST: APIRoute = async ({ request }) => handlePay(request, await runtimeEnv());

// Every other method gets the handler's 405 (with Allow: POST).
export const ALL: APIRoute = POST;

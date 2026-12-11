// Shared unsubscribe input rules. Kept out of the route so the page and the API validate the
// same token/email without importing a server endpoint module.
// Enforced by: lib/unsubscribe.test.ts.
import { EMAIL } from "./intakeRules";

const TOKEN = /^[A-Za-z0-9._~-]{1,128}$/;
const EMAIL_MAX = 254;

/** Trimmed 1..128 chars from the contract's unreserved set. */
export function validToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN.test(value.trim());
}

/** Trimmed ≤254-char address matching the shared EMAIL rule. */
export function validEmail(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return trimmed.length <= EMAIL_MAX && EMAIL.test(trimmed);
}

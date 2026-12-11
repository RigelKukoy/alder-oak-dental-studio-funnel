import { describe, expect, it } from "vitest";
import { createPayState, editNote, respond, retry, selectAction, submit, type PayState } from "./payClient";
import { formatCents } from "./money";

const LINK = {
  lid: "aod_9f4c2a1b",
  service_key: "new_patient_exam",
  exp: "1765000000",
  sig: "x".repeat(42) + "A",
};

function minter(): () => string {
  let n = 0;
  return () => `key-${++n}`;
}

function sendAction(s: PayState, action: "paid" | "dispute", mint: () => string): PayState {
  return submit(selectAction(s, action), mint);
}

const OK_PAID = { status: "ok", lid: LINK.lid, action: "paid", amountCents: 2500 };

describe("payClient — Idempotency-Key per submission intent", () => {
  it("gives paid and dispute different keys", () => {
    const mint = minter();
    const paid = sendAction(createPayState(LINK), "paid", mint);
    const failed = respond(paid, paid.request!, 503, { status: "unavailable" });
    const dispute = sendAction(failed, "dispute", mint);
    expect(paid.key).toBe("key-1");
    expect(dispute.key).toBe("key-2");
    expect(dispute.payload?.action).toBe("dispute");
  });

  it("reuses the key and the exact payload on Try again after a 503", () => {
    const mint = minter();
    const first = sendAction(createPayState(LINK), "paid", mint);
    const failed = respond(first, first.request!, 503, { status: "unavailable" });
    expect(failed.ui).toEqual({ kind: "recoverable" });
    const again = retry(failed, mint);
    expect(again.key).toBe(first.key);
    expect(again.payload).toEqual(first.payload);
    expect(again.request).not.toBe(first.request);
    expect(again.ui).toEqual({ kind: "submitting", action: "paid" });
  });

  it("reuses the key on Try again after a network error or timeout", () => {
    const mint = minter();
    const first = sendAction(createPayState(LINK), "paid", mint);
    const again = retry(respond(first, first.request!, 0, null), mint);
    expect(again.key).toBe(first.key);
  });

  it("clears the key when the note is edited, so Try again mints a new one for the new payload", () => {
    const mint = minter();
    const typed = editNote(createPayState(LINK), "Charged twice");
    const first = sendAction(typed, "dispute", mint);
    const failed = respond(first, first.request!, 503, null);
    const edited = editNote(failed, "Charged twice on 12/01");
    expect(edited.key).toBeNull();
    const again = retry(edited, mint);
    expect(again.key).toBe("key-2");
    expect(again.payload?.note).toBe("Charged twice on 12/01");
  });

  it("keeps the key when the note event carries the same text", () => {
    const mint = minter();
    const first = sendAction(editNote(createPayState(LINK), "a"), "dispute", mint);
    const failed = respond(first, first.request!, 503, null);
    expect(retry(editNote(failed, "a"), mint).key).toBe(first.key);
  });
});

describe("payClient — responses", () => {
  it("ignores a response for a superseded request", () => {
    const mint = minter();
    const first = sendAction(createPayState(LINK), "paid", mint);
    const timedOut = respond(first, first.request!, 0, null);
    const second = retry(timedOut, mint);
    const late = respond(second, first.request!, 200, OK_PAID);
    expect(late).toBe(second);
    expect(late.ui).toEqual({ kind: "submitting", action: "paid" });
    const done = respond(second, second.request!, 200, OK_PAID);
    expect(done.ui).toEqual({ kind: "success", action: "paid", amountCents: 2500 });
  });

  it("preserves the note on a recoverable error and on a 422", () => {
    const mint = minter();
    const first = sendAction(editNote(createPayState(LINK), "Please call me"), "dispute", mint);
    const failed = respond(first, first.request!, 503, null);
    expect(failed.note).toBe("Please call me");
    const refused = respond(first, first.request!, 422, { status: "invalid", field: "note" });
    expect(refused.note).toBe("Please call me");
    expect(refused.ui).toEqual({ kind: "invalid", field: "note" });
  });

  it("treats a 200 without a valid integer amountCents as recoverable", () => {
    const first = sendAction(createPayState(LINK), "paid", minter());
    for (const body of [null, { status: "ok" }, { status: "ok", amountCents: 1.5 }, { status: "ok", amountCents: -1 }]) {
      expect(respond(first, first.request!, 200, body).ui).toEqual({ kind: "recoverable" });
    }
  });

  it("maps a 422 without a field to recoverable rather than a blank error", () => {
    const first = sendAction(createPayState(LINK), "paid", minter());
    expect(respond(first, first.request!, 422, { status: "invalid" }).ui).toEqual({ kind: "recoverable" });
  });
});

describe("payClient — guards and payload", () => {
  it("does not start a second request while one is in flight, or after success", () => {
    const mint = minter();
    const first = sendAction(createPayState(LINK), "paid", mint);
    expect(sendAction(first, "dispute", mint)).toBe(first);
    const done = respond(first, first.request!, 200, OK_PAID);
    expect(sendAction(done, "paid", mint)).toBe(done);
    expect(retry(done, mint)).toBe(done);
  });

  it("only retries from the recoverable state", () => {
    const mint = minter();
    const idle = selectAction(createPayState(LINK), "paid");
    expect(retry(idle, mint)).toBe(idle);
    const first = submit(idle, mint);
    const refused = respond(first, first.request!, 422, { status: "invalid", field: "sig" });
    expect(retry(refused, mint)).toBe(refused);
  });

  it("sends the signed link and a trimmed note only on a dispute", () => {
    const mint = minter();
    const withNote = editNote(createPayState(LINK), "  why two charges?  ");
    expect(sendAction(withNote, "dispute", mint).payload).toEqual({
      ...LINK,
      action: "dispute",
      note: "why two charges?",
    });
    expect(sendAction(withNote, "paid", mint).payload).toEqual({ ...LINK, action: "paid" });
    expect(sendAction(editNote(createPayState(LINK), "   "), "dispute", mint).payload).toEqual({
      ...LINK,
      action: "dispute",
    });
  });
});

describe("formatCents", () => {
  it("renders integer cents exactly, dropping .00 and grouping thousands", () => {
    expect(formatCents(2500)).toBe("$25");
    expect(formatCents(46667)).toBe("$466.67");
    expect(formatCents(480000)).toBe("$4,800");
    expect(formatCents(5)).toBe("$0.05");
    expect(formatCents(0)).toBe("$0");
  });
});
